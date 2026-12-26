using System.Net;

namespace Wegmarkerl.Mobile;

public static class AppHttp
{
    public static HttpClient Create(int versionCode) => Create(versionCode, followRedirects: true);

    /// <summary>For requests that carry a server's session: following a redirect would hand the cookie to any other address.</summary>
    public static HttpClient CreateSignedIn(int versionCode) => Create(versionCode, followRedirects: false);

    private static HttpClient Create(int versionCode, bool followRedirects)
    {
        var client = new HttpClient(new SocketsHttpHandler
        {
            UseCookies = false,
            AllowAutoRedirect = followRedirects,
            AutomaticDecompression = DecompressionMethods.All,
            ConnectTimeout = TimeSpan.FromSeconds(8)
        })
        { Timeout = TimeSpan.FromMinutes(10) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd($"WegmarkerlAndroid/{versionCode}");
        return client;
    }
}
