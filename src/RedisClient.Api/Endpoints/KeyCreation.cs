using System.Globalization;
using RedisClient.Api.Contracts;
using StackExchange.Redis;

namespace RedisClient.Api.Endpoints;

/// <summary>Validated, type-specific arguments for a single atomic key-creation script.</summary>
public sealed record KeyCreatePlan(string Type, string Value1, string Value2, long? TtlSeconds)
{
    public RedisValue[] ToRedisArguments() =>
    [
        Type,
        Value1,
        Value2,
        TtlSeconds?.ToString(CultureInfo.InvariantCulture) ?? "",
    ];
}

/// <summary>Validation and argument building for creating a brand-new key. Kept pure so it is unit-testable.</summary>
public static class KeyCreation
{
    public static bool TryBuild(CreateKeyRequest req, out KeyCreatePlan? plan, out string? error)
    {
        plan = null;
        error = null;

        if (string.IsNullOrEmpty(req.Key))
        {
            error = "Key is required.";
            return false;
        }

        var type = (req.Type ?? "").Trim().ToLowerInvariant();
        if (type is not ("string" or "hash" or "list" or "set" or "zset" or "stream"))
        {
            error = $"Unsupported key type '{req.Type}'. Use string, hash, list, set, zset, or stream.";
            return false;
        }

        if (req.TtlSeconds is <= 0)
        {
            error = "TTL must be a positive number of seconds.";
            return false;
        }

        var value = req.Value ?? "";
        switch (type)
        {
            case "string":
                plan = new KeyCreatePlan(type, value, "", req.TtlSeconds);
                return true;

            case "hash":
                if (string.IsNullOrEmpty(req.Field))
                {
                    error = "Hash field is required.";
                    return false;
                }
                plan = new KeyCreatePlan(type, req.Field, value, req.TtlSeconds);
                return true;

            case "list":
                plan = new KeyCreatePlan(type, value, "", req.TtlSeconds);
                return true;

            case "set":
                if (string.IsNullOrEmpty(value))
                {
                    error = "Set member is required.";
                    return false;
                }
                plan = new KeyCreatePlan(type, value, "", req.TtlSeconds);
                return true;

            case "zset":
                if (string.IsNullOrEmpty(value))
                {
                    error = "Sorted set member is required.";
                    return false;
                }
                if (double.IsNaN(req.Score) || double.IsInfinity(req.Score))
                {
                    error = "Score must be a finite number.";
                    return false;
                }
                plan = new KeyCreatePlan(type, value, req.Score.ToString("R", CultureInfo.InvariantCulture), req.TtlSeconds);
                return true;

            case "stream":
                if (string.IsNullOrEmpty(req.Field))
                {
                    error = "Stream field is required.";
                    return false;
                }
                plan = new KeyCreatePlan(type, req.Field, value, req.TtlSeconds);
                return true;

            default:
                error = "Unsupported key type.";
                return false;
        }
    }
}
