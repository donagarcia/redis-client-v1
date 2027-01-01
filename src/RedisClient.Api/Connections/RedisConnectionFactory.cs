using System.Collections.Concurrent;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
using RedisClient.Api.Contracts;
using StackExchange.Redis;

namespace RedisClient.Api.Connections;

/// <summary>
/// Caches one multiplexer per distinct connection descriptor. Credentials live only in this
/// process's memory (keyed by a hash); the browser keeps the saved connection config locally.
/// </summary>
public sealed class RedisConnectionFactory
{
    private readonly ConcurrentDictionary<string, ConnectionMultiplexer> _cache = new(StringComparer.Ordinal);

    public async Task<(ConnectionMultiplexer? Multiplexer, string? Error)> GetAsync(ConnectionRequest connection, CancellationToken ct)
    {
        var key = CacheKey(connection);
        if (_cache.TryGetValue(key, out var cached) && cached.IsConnected)
            return (cached, null);

        if (_cache.TryRemove(key, out var stale))
            stale.Dispose();

        var options = new ConfigurationOptions
        {
            AbortOnConnectFail = true,
            ConnectTimeout = 5000,
            SyncTimeout = 5000,
            AsyncTimeout = 10000,
            ConnectRetry = 1,
            KeepAlive = 30,
            DefaultDatabase = connection.Db,
            ClientName = "redis-client-v1",
            Ssl = connection.Ssl,
        };

        if (!string.IsNullOrEmpty(connection.Username))
            options.User = connection.Username;
        if (!string.IsNullOrEmpty(connection.Password))
            options.Password = connection.Password;

        if (connection.Ssl && connection.AllowSelfSigned)
        {
            options.CertificateValidation += (_, _, _, errors) =>
                errors == SslPolicyErrors.None || connection.AllowSelfSigned;
        }

        options.EndPoints.Add(connection.Host, connection.Port);

        try
        {
            var multiplexer = await ConnectionMultiplexer.ConnectAsync(options);
            _cache[key] = multiplexer;
            return (multiplexer, null);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception ex)
        {
            return (null, FriendlyError(ex, connection));
        }
    }

    /// <summary>Drops a cached multiplexer (e.g. when the user disconnects or switches servers).</summary>
    public void Forget(ConnectionRequest connection)
    {
        if (_cache.TryRemove(CacheKey(connection), out var mux))
            mux.Dispose();
    }

    private static string CacheKey(ConnectionRequest c)
    {
        // Include credentials in the hash input so a password change reconnects; the key itself
        // is never sent back to the browser.
        var raw = $"{c.Host}|{c.Port}|{c.Username}|{c.Password}|{c.Ssl}|{c.AllowSelfSigned}|{c.Db}";
        return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(raw)));
    }

    private static string FriendlyError(Exception ex, ConnectionRequest connection)
    {
        // Unwrap AggregateException from ConnectAsync when needed.
        if (ex is AggregateException agg && agg.InnerExceptions.Count > 0)
            ex = agg.InnerExceptions[0];

        var message = ex.Message;
        if (message.Contains("WRONGPASS", StringComparison.OrdinalIgnoreCase) ||
            message.Contains("invalid username-password", StringComparison.OrdinalIgnoreCase) ||
            message.Contains("invalid password", StringComparison.OrdinalIgnoreCase))
            return "Authentication failed. Check the username/password for this Redis server.";
        if (message.Contains("NOAUTH", StringComparison.OrdinalIgnoreCase) ||
            message.Contains("Authentication is required", StringComparison.OrdinalIgnoreCase))
            return "This Redis server requires a password.";
        if (ex is System.Net.Sockets.SocketException)
            return $"Could not reach {message}";
        if (message.Contains("It was not possible to connect", StringComparison.OrdinalIgnoreCase) ||
            message.Contains("UnableToConnect", StringComparison.OrdinalIgnoreCase) ||
            message.Contains("connection refused", StringComparison.OrdinalIgnoreCase))
            return $"Could not connect to {connection.Host}:{connection.Port}. Check that Redis is running and reachable, and that the host, port, and TLS settings are correct.";
        if (message.Contains("SSL", StringComparison.OrdinalIgnoreCase) ||
            message.Contains("certificate", StringComparison.OrdinalIgnoreCase))
            return "TLS handshake failed. Check TLS settings or allow self-signed certificates.";

        var firstLine = message.Split('\n')[0].Trim();
        return firstLine.Length > 240 ? firstLine[..240] : firstLine;
    }
}
