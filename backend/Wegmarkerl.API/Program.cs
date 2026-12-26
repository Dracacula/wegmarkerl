using Wegmarkerl.API;

var app = WebApplication.CreateBuilder(args).AddWegmarkerlServer().Build();
await app.InitializeWegmarkerlAsync();
app.UseWegmarkerlServer();
app.Run();

public partial class Program;
