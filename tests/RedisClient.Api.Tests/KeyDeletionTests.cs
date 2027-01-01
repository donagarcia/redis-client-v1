using RedisClient.Api.Contracts;
using RedisClient.Api.Endpoints;
using Xunit;

namespace RedisClient.Api.Tests;

public class KeyDeletionTests
{
    private static DeleteKeyRequest Request(string key, string confirm) =>
        new() { Key = key, Confirm = confirm };

    [Theory]
    [InlineData("")]
    [InlineData(null)]
    public void Rejects_missing_key_even_when_confirm_matches(string? key)
    {
        var ok = KeyDeletion.TryBuild(Request(key!, key!), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("Key is required.", error);
    }

    [Fact]
    public void Rejects_empty_confirmation()
    {
        var ok = KeyDeletion.TryBuild(Request("user:42", ""), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("Confirmation does not match the key name; delete aborted.", error);
    }

    [Fact]
    public void Rejects_partial_confirmation()
    {
        var ok = KeyDeletion.TryBuild(Request("user:42:profile", "user:42"), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Contains("Confirmation does not match", error);
    }

    [Fact]
    public void Rejects_confirmation_with_different_casing()
    {
        var ok = KeyDeletion.TryBuild(Request("User:42", "user:42"), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Contains("Confirmation does not match", error);
    }

    [Fact]
    public void Rejects_confirmation_with_extra_whitespace()
    {
        var ok = KeyDeletion.TryBuild(Request("user:42", "user:42 "), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Contains("Confirmation does not match", error);
    }

    [Fact]
    public void Rejects_confirmation_with_similar_unicode()
    {
        var ok = KeyDeletion.TryBuild(Request("caf\u00e9", "cafe\u0301"), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Contains("Confirmation does not match", error);
    }

    [Fact]
    public void Accepts_exact_match()
    {
        var ok = KeyDeletion.TryBuild(Request("user:42", "user:42"), out var plan, out var error);

        Assert.True(ok);
        Assert.Null(error);
        Assert.NotNull(plan);
        Assert.Equal("user:42", plan.Key);
    }

    [Fact]
    public void Preserves_key_name_verbatim()
    {
        var ok = KeyDeletion.TryBuild(Request("  spaced:key  ", "  spaced:key  "), out var plan, out _);

        Assert.True(ok);
        Assert.Equal("  spaced:key  ", plan!.Key);
    }

    [Fact]
    public void Plan_exposes_redis_key_verbatim()
    {
        var ok = KeyDeletion.TryBuild(Request("ключ:1", "ключ:1"), out var plan, out _);

        Assert.True(ok);
        Assert.Equal("ключ:1", plan!.ToRedisKey().ToString());
    }
}
