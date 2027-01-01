using RedisClient.Api.Contracts;
using StackExchange.Redis;

namespace RedisClient.Api.Endpoints;

/// <summary>Validated target for deleting a single key after explicit confirmation.</summary>
public sealed record KeyDeletionPlan(string Key)
{
    public RedisKey ToRedisKey() => Key;
}

/// <summary>Validation for deleting a key. Kept pure so it is unit-testable.</summary>
public static class KeyDeletion
{
    public static bool TryBuild(DeleteKeyRequest req, out KeyDeletionPlan? plan, out string? error)
    {
        plan = null;
        error = null;

        if (string.IsNullOrEmpty(req.Key))
        {
            error = "Key is required.";
            return false;
        }

        if (!string.Equals(req.Confirm, req.Key, StringComparison.Ordinal))
        {
            error = "Confirmation does not match the key name; delete aborted.";
            return false;
        }

        plan = new KeyDeletionPlan(req.Key);
        return true;
    }
}
