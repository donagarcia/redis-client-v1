using System.Globalization;
using RedisClient.Api.Contracts;
using RedisClient.Api.Endpoints;
using Xunit;

namespace RedisClient.Api.Tests;

public class KeyCreationTests
{
    private static CreateKeyRequest Request(
        string key = "new:key",
        string type = "string",
        string? value = null,
        string? field = null,
        double score = 0,
        long? ttlSeconds = null) =>
        new()
        {
            Key = key,
            Type = type,
            Value = value,
            Field = field,
            Score = score,
            TtlSeconds = ttlSeconds,
        };

    private static string[] Args(KeyCreatePlan plan) => plan.ToRedisArguments().Select(v => v.ToString()).ToArray();

    [Fact]
    public void Rejects_missing_key()
    {
        var ok = KeyCreation.TryBuild(Request(key: ""), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("Key is required.", error);
    }

    [Theory]
    [InlineData("")]
    [InlineData("blob")]
    [InlineData("StringSet")]
    public void Rejects_unsupported_types(string type)
    {
        var ok = KeyCreation.TryBuild(Request(type: type), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Contains("Unsupported key type", error);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void Rejects_non_positive_ttl(long ttl)
    {
        var ok = KeyCreation.TryBuild(Request(ttlSeconds: ttl), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("TTL must be a positive number of seconds.", error);
    }

    [Fact]
    public void String_allows_empty_value_and_no_expiry()
    {
        var ok = KeyCreation.TryBuild(Request(value: null), out var plan, out var error);

        Assert.True(ok);
        Assert.Null(error);
        Assert.Equal(new KeyCreatePlan("string", "", "", null), plan);
        Assert.Equal(new[] { "string", "", "", "" }, Args(plan!));
    }

    [Fact]
    public void String_preserves_value_and_ttl()
    {
        var ok = KeyCreation.TryBuild(Request(value: "hello\nworld", ttlSeconds: 3600), out var plan, out _);

        Assert.True(ok);
        Assert.Equal(new KeyCreatePlan("string", "hello\nworld", "", 3600), plan);
        Assert.Equal(new[] { "string", "hello\nworld", "", "3600" }, Args(plan!));
    }

    [Fact]
    public void Type_is_trimmed_and_case_insensitive()
    {
        var ok = KeyCreation.TryBuild(Request(type: "  HASH ", field: "name", value: "Ada"), out var plan, out _);

        Assert.True(ok);
        Assert.Equal("hash", plan!.Type);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void Hash_requires_field(string? field)
    {
        var ok = KeyCreation.TryBuild(Request(type: "hash", field: field, value: "Ada"), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("Hash field is required.", error);
    }

    [Fact]
    public void Hash_maps_field_and_value()
    {
        var ok = KeyCreation.TryBuild(Request(type: "hash", field: "name", value: "Ada", ttlSeconds: 60), out var plan, out _);

        Assert.True(ok);
        Assert.Equal(new KeyCreatePlan("hash", "name", "Ada", 60), plan);
        Assert.Equal(new[] { "hash", "name", "Ada", "60" }, Args(plan!));
    }

    [Fact]
    public void List_maps_initial_item()
    {
        var ok = KeyCreation.TryBuild(Request(type: "list", value: "job-a"), out var plan, out _);

        Assert.True(ok);
        Assert.Equal(new KeyCreatePlan("list", "job-a", "", null), plan);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void Set_requires_member(string? value)
    {
        var ok = KeyCreation.TryBuild(Request(type: "set", value: value), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("Set member is required.", error);
    }

    [Fact]
    public void Set_maps_member()
    {
        var ok = KeyCreation.TryBuild(Request(type: "set", value: "alpha", ttlSeconds: 30), out var plan, out _);

        Assert.True(ok);
        Assert.Equal(new KeyCreatePlan("set", "alpha", "", 30), plan);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void Sorted_set_requires_member(string? value)
    {
        var ok = KeyCreation.TryBuild(Request(type: "zset", value: value, score: 1), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("Sorted set member is required.", error);
    }

    [Theory]
    [InlineData(double.NaN)]
    [InlineData(double.PositiveInfinity)]
    [InlineData(double.NegativeInfinity)]
    public void Sorted_set_rejects_non_finite_scores(double score)
    {
        var ok = KeyCreation.TryBuild(Request(type: "zset", value: "alice", score: score), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("Score must be a finite number.", error);
    }

    [Fact]
    public void Sorted_set_formats_score_with_invariant_culture()
    {
        var previous = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = new CultureInfo("de-DE");
            var ok = KeyCreation.TryBuild(Request(type: "zset", value: "alice", score: -1.5), out var plan, out _);

            Assert.True(ok);
            Assert.Equal(new KeyCreatePlan("zset", "alice", "-1.5", null), plan);
            Assert.Equal(new[] { "zset", "alice", "-1.5", "" }, Args(plan!));
        }
        finally
        {
            CultureInfo.CurrentCulture = previous;
        }
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void Stream_requires_field(string? field)
    {
        var ok = KeyCreation.TryBuild(Request(type: "stream", field: field, value: "signup"), out var plan, out var error);

        Assert.False(ok);
        Assert.Null(plan);
        Assert.Equal("Stream field is required.", error);
    }

    [Fact]
    public void Stream_maps_field_and_value()
    {
        var ok = KeyCreation.TryBuild(Request(type: "stream", field: "event", value: "signup", ttlSeconds: 120), out var plan, out _);

        Assert.True(ok);
        Assert.Equal(new KeyCreatePlan("stream", "event", "signup", 120), plan);
        Assert.Equal(new[] { "stream", "event", "signup", "120" }, Args(plan!));
    }
}