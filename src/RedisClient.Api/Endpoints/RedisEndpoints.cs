using System.Diagnostics;
using RedisClient.Api.Connections;
using RedisClient.Api.Contracts;
using StackExchange.Redis;

namespace RedisClient.Api.Endpoints;

public static class RedisEndpoints
{
    /// <summary>Cap on elements returned for a single key; protects the browser from huge values.</summary>
    private const int MaxEntries = 2000;

    private const string ListRemoveAtIndexScript = """
        local current = redis.call('LINDEX', KEYS[1], ARGV[1])
        if not current then return 0 end
        redis.call('LSET', KEYS[1], ARGV[1], ARGV[2])
        redis.call('LREM', KEYS[1], 1, ARGV[2])
        return 1
        """;

    /// <summary>
    /// Renames an existing key without overwriting a destination key. Preserves TTL and type.
    /// Returns -1 if the source is missing, 0 if the destination exists, 1 on success.
    /// </summary>
    private const string RenameKeyScript = """
        if redis.call('EXISTS', KEYS[1]) == 0 then return -1 end
        if redis.call('EXISTS', KEYS[2]) == 1 then return 0 end
        redis.call('RENAME', KEYS[1], KEYS[2])
        return 1
        """;

    /// <summary>
    /// Creates a key only when it does not already exist, so "New key" can never overwrite
    /// data. ARGV: [type, value1, value2, ttlSeconds]. value1/value2 depend on type.
    /// </summary>
    private const string CreateKeyScript = """
        if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
        local t = ARGV[1]
        if t == 'string' then
            redis.call('SET', KEYS[1], ARGV[2])
        elseif t == 'hash' then
            redis.call('HSET', KEYS[1], ARGV[2], ARGV[3])
        elseif t == 'list' then
            redis.call('RPUSH', KEYS[1], ARGV[2])
        elseif t == 'set' then
            redis.call('SADD', KEYS[1], ARGV[2])
        elseif t == 'zset' then
            redis.call('ZADD', KEYS[1], ARGV[3], ARGV[2])
        elseif t == 'stream' then
            redis.call('XADD', KEYS[1], '*', ARGV[2], ARGV[3])
        else
            return redis.error_reply('Unsupported key type ' .. t)
        end
        if ARGV[4] ~= '' then redis.call('EXPIRE', KEYS[1], ARGV[4]) end
        return 1
        """;

    public static void MapRedisEndpoints(this WebApplication app)
    {
        app.MapGet("/health", () => Results.Ok(new { status = "ok" }));

        var api = app.MapGroup("/api");

        api.MapPost("/connect", async (ConnectionRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
        {
            var (mux, error) = await factory.GetAsync(req, ct);
            if (mux is null)
                return Error(StatusCodes.Status502BadGateway, error ?? "Could not connect to Redis.");

            try
            {
                var db = mux.GetDatabase(req.Db);
                var sw = Stopwatch.StartNew();
                await db.PingAsync();
                sw.Stop();

                var info = (string?)await db.ExecuteAsync("INFO", "server") ?? "";
                var fields = ParseInfo(info);
                var databases = 16;
                try
                {
                    var config = (RedisResult)await db.ExecuteAsync("CONFIG", "GET", "databases");
                    var arr = (RedisResult[])config;
                    if (arr.Length >= 2 && int.TryParse(arr[1].ToString(), out var configured) && configured > 0)
                        databases = configured;
                }
                catch (RedisServerException)
                {
                    // CONFIG may be disabled on managed Redis; fall back to the Redis default.
                }

                long dbSize = 0;
                try { dbSize = (long)await db.ExecuteAsync("DBSIZE"); } catch (RedisServerException) { }

                return Results.Ok(new ConnectResponse
                {
                    Connected = true,
                    ServerVersion = fields.GetValueOrDefault("redis_version", "unknown"),
                    RedisMode = fields.GetValueOrDefault("redis_mode", ""),
                    Databases = databases,
                    DbSize = dbSize,
                    LatencyMs = Math.Round(sw.Elapsed.TotalMilliseconds, 1),
                });
            }
            catch (Exception ex) when (ex is RedisServerException or RedisConnectionException or RedisTimeoutException)
            {
                return Error(StatusCodes.Status502BadGateway, ex.Message);
            }
        });

        api.MapPost("/disconnect", (ConnectionRequest req, RedisConnectionFactory factory) =>
        {
            factory.Forget(req);
            return Results.Ok(new OkResponse(true));
        });

        api.MapPost("/keys/scan", (ScanRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                var pattern = string.IsNullOrEmpty(req.Pattern) ? "*" : req.Pattern;
                var count = Math.Clamp(req.Count, 10, 1000);
                var cursor = string.IsNullOrEmpty(req.Cursor) ? "0" : req.Cursor;

                var args = new List<object> { cursor, "MATCH", pattern, "COUNT", count };
                var typeFilter = (req.Type ?? "any").Trim().ToLowerInvariant();
                if (typeFilter is not ("any" or ""))
                {
                    if (typeFilter is not ("string" or "hash" or "list" or "set" or "zset" or "stream"))
                        return Error(StatusCodes.Status400BadRequest, $"Unsupported type filter '{req.Type}'.");
                    args.Add("TYPE");
                    args.Add(typeFilter);
                }

                var raw = (RedisResult[])(await db.ExecuteAsync("SCAN", args.ToArray()))!;
                var nextCursor = raw[0].ToString();
                var rawKeys = (RedisResult[]?)raw[1] ?? [];
                var keys = rawKeys.Select(k => (string?)k ?? "").Where(k => k.Length > 0).ToList();

                // Fetch type + TTL for every key in one pipelined batch.
                var batch = db.CreateBatch();
                var pending = keys.Select(k => (
                    Key: k,
                    Type: batch.KeyTypeAsync(k),
                    Pttl: batch.ExecuteAsync("PTTL", k)
                )).ToList();
                batch.Execute();

                var summaries = new List<KeySummary>(pending.Count);
                foreach (var item in pending)
                {
                    var type = NormalizeType(await item.Type);
                    long pttl = -1;
                    try { pttl = (long)(await item.Pttl); } catch { /* key may have expired mid-scan */ }
                    if (type == "none") continue;
                    summaries.Add(new KeySummary { Key = item.Key, Type = type, PttlMs = pttl });
                }

                summaries.Sort((a, b) => string.CompareOrdinal(a.Key, b.Key));
                return Results.Ok(new ScanResponse { Cursor = nextCursor, Keys = summaries });
            }));

        api.MapPost("/key/read", (KeyRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");

                var key = req.Key;
                var type = await db.KeyTypeAsync(key);
                if (type == RedisType.None)
                    return Error(StatusCodes.Status404NotFound, $"Key '{key}' no longer exists.");

                var pttl = await PttlAsync(db, key);
                var response = new KeyReadResponse
                {
                    Key = key,
                    Type = NormalizeType(type),
                    PttlMs = pttl,
                };

                switch (type)
                {
                    case RedisType.String:
                    {
                        var value = await db.StringGetAsync(key);
                        var bytes = (byte[]?)value;
                        response = response with
                        {
                            StringValue = (string?)value ?? "",
                            Length = bytes?.Length ?? 0,
                        };
                        break;
                    }
                    case RedisType.Hash:
                    {
                        var entries = new List<HashEntryDto>();
                        var truncated = false;
                        var cursor = "0";
                        do
                        {
                            var raw = (RedisResult[])await db.ExecuteAsync("HSCAN", key, cursor, "COUNT", 500);
                            cursor = raw[0].ToString();
                            var flat = (RedisResult[])raw[1];
                            for (var i = 0; i + 1 < flat.Length; i += 2)
                            {
                                if (entries.Count >= MaxEntries) { truncated = true; break; }
                                entries.Add(new HashEntryDto((string?)flat[i] ?? "", (string?)flat[i + 1] ?? ""));
                            }
                            if (truncated) break;
                        } while (cursor != "0");

                        response = response with
                        {
                            Length = await db.HashLengthAsync(key),
                            HashEntries = entries,
                            Truncated = truncated,
                        };
                        break;
                    }
                    case RedisType.List:
                    {
                        var length = await db.ListLengthAsync(key);
                        var values = await db.ListRangeAsync(key, 0, Math.Min(length, MaxEntries) - 1);
                        response = response with
                        {
                            Length = length,
                            ListItems = values.Select((v, i) => new ListItemDto(i, (string?)v ?? "")).ToList(),
                            Truncated = length > MaxEntries,
                        };
                        break;
                    }
                    case RedisType.Set:
                    {
                        var members = new List<string>();
                        var truncated = false;
                        var cursor = "0";
                        do
                        {
                            var raw = (RedisResult[])await db.ExecuteAsync("SSCAN", key, cursor, "COUNT", 500);
                            cursor = raw[0].ToString();
                            var items = (RedisResult[])raw[1];
                            foreach (var item in items)
                            {
                                if (members.Count >= MaxEntries) { truncated = true; break; }
                                members.Add((string?)item ?? "");
                            }
                            if (truncated) break;
                        } while (cursor != "0");

                        response = response with
                        {
                            Length = await db.SetLengthAsync(key),
                            SetMembers = members,
                            Truncated = truncated,
                        };
                        break;
                    }
                    case RedisType.SortedSet:
                    {
                        var length = await db.SortedSetLengthAsync(key);
                        var entries = await db.SortedSetRangeByRankWithScoresAsync(key, 0, Math.Min(length, MaxEntries) - 1, Order.Ascending);
                        response = response with
                        {
                            Length = length,
                            ZsetEntries = entries.Select(e => new ZSetEntryDto((string?)e.Element ?? "", e.Score)).ToList(),
                            Truncated = length > MaxEntries,
                        };
                        break;
                    }
                    case RedisType.Stream:
                    {
                        var length = await db.StreamLengthAsync(key);
                        var entries = await db.StreamRangeAsync(key, count: MaxEntries);
                        response = response with
                        {
                            Length = length,
                            StreamEntries = entries.Select(e => new StreamEntryDto(
                                e.Id.ToString(),
                                e.Values.Select(v => new StreamFieldDto((string?)v.Name ?? "", (string?)v.Value ?? "")).ToList()
                            )).ToList(),
                            Truncated = length > MaxEntries,
                        };
                        break;
                    }
                    default:
                        return Error(StatusCodes.Status400BadRequest, $"Unsupported key type '{response.Type}'.");
                }

                return Results.Ok(response);
            }));

        api.MapPost("/key/create", (CreateKeyRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
        {
            if (!KeyCreation.TryBuild(req, out var plan, out var error))
                return Task.FromResult(Error(StatusCodes.Status400BadRequest, error ?? "Invalid key."));

            return WithDb(req.Connection, factory, ct, async db =>
            {
                var created = (long)await db.ScriptEvaluateAsync(
                    CreateKeyScript,
                    new RedisKey[] { req.Key },
                    (RedisValue[])plan!.ToRedisArguments());

                if (created == 0)
                    return Error(StatusCodes.Status409Conflict, $"Key '{req.Key}' already exists. Choose a different name or edit the existing key.");

                return Results.Ok(new OkResponse(true));
            });
        });

        api.MapPost("/key/rename", (RenameKeyRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (!KeyRenaming.TryBuild(req, out var plan, out var error))
                    return Error(StatusCodes.Status400BadRequest, error!);

                var result = (int)await db.ScriptEvaluateAsync(
                    RenameKeyScript,
                    plan!.ToRedisKeys());

                if (result == -1)
                    return Error(StatusCodes.Status404NotFound, $"Key '{req.Key}' no longer exists.");
                if (result == 0)
                    return Error(StatusCodes.Status409Conflict, $"Key '{req.NewKey}' already exists. Choose a different name.");

                return Results.Ok(new OkResponse(true));
            }));

        api.MapPost("/key/string", (SetStringRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                if (req.TtlSeconds is <= 0)
                    return Error(StatusCodes.Status400BadRequest, "TTL must be a positive number of seconds.");

                var key = req.Key;
                var type = await db.KeyTypeAsync(key);
                if (type != RedisType.None && type != RedisType.String)
                    return Error(StatusCodes.Status400BadRequest, $"Key '{key}' is a {NormalizeType(type)}; it cannot be edited as a string.");

                if (req.TtlSeconds is { } ttl)
                    await db.StringSetAsync(key, req.Value, TimeSpan.FromSeconds(ttl));
                else
                    await db.StringSetAsync(key, req.Value, expiry: null, keepTtl: true);

                return Results.Ok(new OkResponse(true));
            }));

        api.MapPost("/key/ttl", (SetTtlRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                if (await db.KeyExistsAsync(req.Key) == false)
                    return Error(StatusCodes.Status404NotFound, $"Key '{req.Key}' no longer exists.");

                if (req.TtlSeconds is null)
                {
                    await db.KeyPersistAsync(req.Key);
                }
                else
                {
                    if (req.TtlSeconds <= 0)
                        return Error(StatusCodes.Status400BadRequest, "TTL must be a positive number of seconds.");
                    await db.KeyExpireAsync(req.Key, TimeSpan.FromSeconds(req.TtlSeconds.Value));
                }

                return Results.Ok(new OkResponse(true));
            }));

        api.MapPost("/key/delete", (DeleteKeyRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                if (!string.Equals(req.Confirm, req.Key, StringComparison.Ordinal))
                    return Error(StatusCodes.Status400BadRequest, "Confirmation does not match the key name; delete aborted.");

                var deleted = await db.KeyDeleteAsync(req.Key);
                return Results.Ok(new OkResponse(deleted));
            }));

        api.MapPost("/key/hash/field", (HashFieldRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                await db.HashSetAsync(req.Key, req.Field, req.Value ?? "");
                return Results.Ok(new OkResponse(true));
            }));

        api.MapPost("/key/hash/field/delete", (HashFieldRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                await db.HashDeleteAsync(req.Key, req.Field);
                return Results.Ok(new OkResponse(true));
            }));

        api.MapPost("/key/list/item", (ListEntryRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                if (req.Index < 0)
                    return Error(StatusCodes.Status400BadRequest, "Index must be zero or greater.");
                await db.ListSetByIndexAsync(req.Key, req.Index, req.Value ?? "");
                return Results.Ok(new OkResponse(true));
            }));

        api.MapPost("/key/list/push", (ListEntryRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                var left = string.Equals(req.Direction, "left", StringComparison.OrdinalIgnoreCase);
                if (left)
                    await db.ListLeftPushAsync(req.Key, req.Value ?? "");
                else
                    await db.ListRightPushAsync(req.Key, req.Value ?? "");
                return Results.Ok(new OkResponse(true));
            }));

        api.MapPost("/key/list/item/delete", (ListEntryRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                if (req.Index < 0)
                    return Error(StatusCodes.Status400BadRequest, "Index must be zero or greater.");

                // LREM removes by value, so tag the target slot with a unique token first.
                var token = "redis-client-v1:" + Guid.NewGuid().ToString("N");
                var removed = (long)await db.ScriptEvaluateAsync(
                    ListRemoveAtIndexScript,
                    new RedisKey[] { req.Key },
                    new RedisValue[] { req.Index, token });

                if (removed == 0)
                    return Error(StatusCodes.Status404NotFound, $"List index {req.Index} no longer exists.");
                return Results.Ok(new OkResponse(true));
            }));

        api.MapPost("/key/set/member", (SetMemberRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                await db.SetAddAsync(req.Key, req.Member);
                return Results.Ok(new OkResponse(true));
            }));

        api.MapPost("/key/set/member/delete", (SetMemberRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                await db.SetRemoveAsync(req.Key, req.Member);
                return Results.Ok(new OkResponse(true));
            }));

        api.MapPost("/key/zset/entry", (ZSetEntryRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                if (double.IsNaN(req.Score) || double.IsInfinity(req.Score))
                    return Error(StatusCodes.Status400BadRequest, "Score must be a finite number.");
                await db.SortedSetAddAsync(req.Key, req.Member, req.Score);
                return Results.Ok(new OkResponse(true));
            }));

        api.MapPost("/key/zset/entry/delete", (SetMemberRequest req, RedisConnectionFactory factory, CancellationToken ct) =>
            WithDb(req.Connection, factory, ct, async db =>
            {
                if (string.IsNullOrEmpty(req.Key))
                    return Error(StatusCodes.Status400BadRequest, "Key is required.");
                await db.SortedSetRemoveAsync(req.Key, req.Member);
                return Results.Ok(new OkResponse(true));
            }));
    }

    private static async Task<IResult> WithDb(
        ConnectionRequest connection,
        RedisConnectionFactory factory,
        CancellationToken ct,
        Func<IDatabase, Task<IResult>> action)
    {
        var (mux, error) = await factory.GetAsync(connection, ct);
        if (mux is null)
            return Error(StatusCodes.Status502BadGateway, error ?? "Could not connect to Redis.");

        try
        {
            return await action(mux.GetDatabase(connection.Db));
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (RedisConnectionException ex)
        {
            return Error(StatusCodes.Status502BadGateway, "Redis connection error: " + FirstLine(ex.Message));
        }
        catch (RedisTimeoutException)
        {
            return Error(StatusCodes.Status504GatewayTimeout, "Redis request timed out.");
        }
        catch (RedisServerException ex)
        {
            return Error(StatusCodes.Status400BadRequest, ex.Message);
        }
        catch (ArgumentException ex)
        {
            return Error(StatusCodes.Status400BadRequest, ex.Message);
        }
        catch (Exception ex)
        {
            return Error(StatusCodes.Status500InternalServerError, FirstLine(ex.Message));
        }
    }

    private static IResult Error(int statusCode, string message) =>
        Results.Json(new { error = message }, statusCode: statusCode);

    private static async Task<long> PttlAsync(IDatabase db, RedisKey key)
    {
        var result = await db.ExecuteAsync("PTTL", key);
        return result.IsNull ? -1 : (long)result;
    }

    private static string NormalizeType(RedisType type) => type switch
    {
        RedisType.None => "none",
        RedisType.String => "string",
        RedisType.Hash => "hash",
        RedisType.List => "list",
        RedisType.Set => "set",
        RedisType.SortedSet => "zset",
        RedisType.Stream => "stream",
        _ => type.ToString().ToLowerInvariant(),
    };

    private static Dictionary<string, string> ParseInfo(string info)
    {
        var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var line in info.Split('\n'))
        {
            var trimmed = line.Trim();
            var colon = trimmed.IndexOf(':');
            if (colon <= 0) continue;
            result[trimmed[..colon]] = trimmed[(colon + 1)..];
        }
        return result;
    }

    private static string FirstLine(string message)
    {
        var line = message.Split('\n')[0].Trim();
        return line.Length > 300 ? line[..300] : line;
    }
}
