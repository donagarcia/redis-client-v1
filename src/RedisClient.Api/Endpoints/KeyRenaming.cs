using RedisClient.Api.Contracts;
using StackExchange.Redis;

namespace RedisClient.Api.Endpoints;

/// <summary>Validated arguments for an atomic rename that never overwrites an existing key.</summary>
public sealed record KeyRenamePlan(string OldKey, string NewKey)
{
    public RedisKey[] ToRedisKeys() => [OldKey, NewKey];
}

/// <summary>Validation for renaming an existing key. Kept pure so it is unit-testable.</summary>
public static class KeyRenaming
{
    public static bool TryBuild(RenameKeyRequest req, out KeyRenamePlan? plan, out string? error)
    {
        plan = null;
        error = null;

        if (string.IsNullOrEmpty(req.Key))
        {
            error = "Key is required.";
            return false;
        }

        if (string.IsNullOrEmpty(req.NewKey))
        {
            error = "New key name is required.";
            return false;
        }

        if (string.Equals(req.Key, req.NewKey, StringComparison.Ordinal))
        {
            error = "New key name must be different from the current name.";
            return false;
        }

        plan = new KeyRenamePlan(req.Key, req.NewKey);
        return true;
    }
}
