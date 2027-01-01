using RedisClient.Api.Connections;
using RedisClient.Api.Endpoints;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<RedisConnectionFactory>();

var app = builder.Build();

app.MapRedisEndpoints();

app.Run();

public partial class Program;
