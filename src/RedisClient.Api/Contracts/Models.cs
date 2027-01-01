namespace RedisClient.Api.Contracts;

/// <summary>Describes how to reach the Redis server. Sent with each request; never stored server-side.</summary>
public sealed record ConnectionRequest
{
    public string Host { get; init; } = "localhost";
    public int Port { get; init; } = 6379;
    public string? Username { get; init; }
    public string? Password { get; init; }
    public bool Ssl { get; init; }
    public bool AllowSelfSigned { get; init; }
    public int Db { get; init; }
}

public sealed record ScanRequest
{
    public ConnectionRequest Connection { get; init; } = new();
    public string Pattern { get; init; } = "*";
    public string Type { get; init; } = "any";
    public string Cursor { get; init; } = "0";
    public int Count { get; init; } = 200;
}

public sealed record KeyRequest
{
    public ConnectionRequest Connection { get; init; } = new();
    public string Key { get; init; } = "";
}

public sealed record SetStringRequest
{
    public ConnectionRequest Connection { get; init; } = new();
    public string Key { get; init; } = "";
    public string Value { get; init; } = "";
    /// <summary>When null, the existing TTL is kept (KEEPTTL). When set, the key expires after this many seconds.</summary>
    public long? TtlSeconds { get; init; }
}

public sealed record CreateKeyRequest
{
    public ConnectionRequest Connection { get; init; } = new();
    public string Key { get; init; } = "";
    public string Type { get; init; } = "string";
    /// <summary>String/list value, hash value, set/zset member, or stream value depending on Type.</summary>
    public string? Value { get; init; }
    /// <summary>Hash field or stream field. Required for hash and stream keys.</summary>
    public string? Field { get; init; }
    /// <summary>Score for sorted set members; ignored for other types.</summary>
    public double Score { get; init; }
    /// <summary>Optional expiration applied atomically when the key is created.</summary>
    public long? TtlSeconds { get; init; }
}

public sealed record SetTtlRequest
{
    public ConnectionRequest Connection { get; init; } = new();
    public string Key { get; init; } = "";
    /// <summary>Null removes the expiry (PERSIST).</summary>
    public long? TtlSeconds { get; init; }
}

public sealed record RenameKeyRequest
{
    public ConnectionRequest Connection { get; init; } = new();
    public string Key { get; init; } = "";
    public string NewKey { get; init; } = "";
}

public sealed record DeleteKeyRequest
{
    public ConnectionRequest Connection { get; init; } = new();
    public string Key { get; init; } = "";
    /// <summary>Must exactly equal Key; a server-side danger guard against accidental deletes.</summary>
    public string Confirm { get; init; } = "";
}

public sealed record HashFieldRequest
{
    public ConnectionRequest Connection { get; init; } = new();
    public string Key { get; init; } = "";
    public string Field { get; init; } = "";
    public string? Value { get; init; }
}

public sealed record ListEntryRequest
{
    public ConnectionRequest Connection { get; init; } = new();
    public string Key { get; init; } = "";
    public long Index { get; init; }
    public string? Value { get; init; }
    public string? Direction { get; init; }
}

public sealed record SetMemberRequest
{
    public ConnectionRequest Connection { get; init; } = new();
    public string Key { get; init; } = "";
    public string Member { get; init; } = "";
}

public sealed record ZSetEntryRequest
{
    public ConnectionRequest Connection { get; init; } = new();
    public string Key { get; init; } = "";
    public string Member { get; init; } = "";
    public double Score { get; init; }
}

// ---------- Response DTOs ----------

public sealed record ConnectResponse
{
    public bool Connected { get; init; }
    public string ServerVersion { get; init; } = "";
    public string RedisMode { get; init; } = "";
    public int Databases { get; init; }
    public long DbSize { get; init; }
    public double LatencyMs { get; init; }
}

public sealed record KeySummary
{
    public string Key { get; init; } = "";
    public string Type { get; init; } = "";
    /// <summary>Milliseconds until expiry; -1 = no expiry.</summary>
    public long PttlMs { get; init; }
}

public sealed record ScanResponse
{
    public string Cursor { get; init; } = "0";
    public List<KeySummary> Keys { get; init; } = [];
}

public sealed record HashEntryDto(string Field, string Value);

public sealed record ListItemDto(long Index, string Value);

public sealed record ZSetEntryDto(string Member, double Score);

public sealed record StreamFieldDto(string Field, string Value);

public sealed record StreamEntryDto(string Id, List<StreamFieldDto> Fields);

public sealed record KeyReadResponse
{
    public string Key { get; init; } = "";
    public string Type { get; init; } = "";
    public long PttlMs { get; init; }
    /// <summary>Returned for string keys.</summary>
    public string? StringValue { get; init; }
    /// <summary>Byte length of the string value, or collection cardinality for other types.</summary>
    public long Length { get; init; }
    public bool Truncated { get; init; }
    public List<HashEntryDto> HashEntries { get; init; } = [];
    public List<ListItemDto> ListItems { get; init; } = [];
    public List<string> SetMembers { get; init; } = [];
    public List<ZSetEntryDto> ZsetEntries { get; init; } = [];
    public List<StreamEntryDto> StreamEntries { get; init; } = [];
}

public sealed record OkResponse(bool Ok);
