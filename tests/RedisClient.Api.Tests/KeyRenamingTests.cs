using RedisClient.Api.Contracts;
using RedisClient.Api.Endpoints;
using Xunit;

namespace RedisClient.Api.Tests;

public class KeyRenamingTests
{
    private static RenameKeyRequest Request(string key = "old:key", string newKey = "new:key") =>
        new() { Key = key, NewKey = newKey };

    [Theory]
    [InlineData("")]
    [InlineData(null)]
    public void Rejects_missing_current_key(string? key)
    {
        var ok = KeyRenaming.TryBuild(Request(key: key!), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("Key is required.", error);
    }

    [Theory]
    [InlineData("")]
    [InlineData(null)]
    public void Rejects_missing_new_key(string? newKey)
    {
        var ok = KeyRenaming.TryBuild(Request(newKey: newKey!), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("New key name is required.", error);
    }

    [Fact]
    public void Rejects_renaming_to_the_same_name()
    {
        var ok = KeyRenaming.TryBuild(Request(key: "user:42", newKey: "user:42"), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("New key name must be different from the current name.", error);
    }

    [Fact]
    public void Allows_name_that_differs_by_trailing_whitespace()
    {
        var ok = KeyRenaming.TryBuild(Request(key: "user:42", newKey: "user:42 "), out var plan, out _);

        Assert.True(ok);
        Assert.NotNull(plan);
    }

    [Fact]
    public void Builds_plan_for_simple_rename()
    {
        var ok = KeyRenaming.TryBuild(Request(key: "old", newKey: "new"), out var plan, out var error);

        Assert.True(ok);
        Assert.Null(error);
        Assert.NotNull(plan);
        Assert.Equal("old", plan.OldKey);
        Assert.Equal("new", plan.NewKey);
    }

    [Fact]
    public void Keeps_key_names_verbatim()
    {
        var ok = KeyRenaming.TryBuild(
            Request(key: "user:42:profile", newKey: "  archive:user:42  "),
            out var plan,
            out _);

        Assert.True(ok);
        Assert.Equal("user:42:profile", plan!.OldKey);
        Assert.Equal("  archive:user:42  ", plan.NewKey);
    }

    [Fact]
    public void Is_case_sensitive_when_comparing_names()
    {
        var ok = KeyRenaming.TryBuild(Request(key: "User", newKey: "user"), out var plan, out _);

        Assert.True(ok);
        Assert.Equal("User", plan!.OldKey);
        Assert.Equal("user", plan.NewKey);
    }

    [Fact]
    public void Supports_unicode_and_binary_safe_names()
    {
        var ok = KeyRenaming.TryBuild(Request(key: "ключ:1", newKey: "鍵:1"), out var plan, out _);

        Assert.True(ok);
        Assert.Equal("ключ:1", plan!.OldKey);
        Assert.Equal("鍵:1", plan.NewKey);
    }

    [Fact]
    public void Plan_exposes_both_keys_as_redis_keys_in_order()
    {
        var ok = KeyRenaming.TryBuild(Request(key: "source", newKey: "destination"), out var plan, out _);

        Assert.True(ok);
        var keys = plan!.ToRedisKeys().Select(k => k.ToString()).ToArray();
        Assert.Equal(["source", "destination"], keys);
    }
}
