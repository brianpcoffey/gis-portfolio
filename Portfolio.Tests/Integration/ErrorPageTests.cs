using System.Net;
using System.Text;

namespace Portfolio.Tests.Integration;

/// <summary>What a visitor sees when something is wrong: a real page in a browser, a bare status for everything else.</summary>
public class ErrorPageTests
{
    private const string Browser = "text/html,application/xhtml+xml,*/*;q=0.8";

    private static async Task<(HttpResponseMessage Response, string Body)> GetAsync(string path, string? accept)
    {
        await using var f = new PortfolioAppFactory();
        var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (accept is not null)
            request.Headers.TryAddWithoutValidation("Accept", accept);

        var response = await f.Client().SendAsync(request, TestContext.Current.CancellationToken);
        return (response, await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
    }

    [Theory]
    [InlineData("/no-such-page")]
    [InlineData("/Projects/NoSuchDemo?x=1")]
    public async Task WrongAddress_InABrowser_ShowsTheNotFoundPage(string path)
    {
        // Act
        var (response, body) = await GetAsync(path, Browser);

        // Assert
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("text/html", response.Content.Headers.ContentType?.MediaType);
        Assert.Contains("<h1>Page Not Found</h1>", body, StringComparison.Ordinal);
        Assert.Contains("ReturnUrl=" + Uri.EscapeDataString(path), body, StringComparison.Ordinal);
        Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
    }

    [Theory]
    [InlineData("/no-such-page", null)]
    [InlineData("/no-such-page", "application/json")]
    [InlineData("/api/v1/no-such-route", Browser)]
    public async Task WrongAddress_FromAScriptOrTheApi_StaysEmpty(string path, string? accept)
    {
        // Act
        var (response, body) = await GetAsync(path, accept);

        // Assert
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Empty(body);
    }

    [Fact]
    public async Task GoogleCallback_WithoutASignIn_ReturnsToTheSignInPage()
    {
        // Act
        var (response, _) = await GetAsync("/signin-google", Browser);

        // Assert
        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal("/Login?failed=true", response.Headers.Location?.OriginalString);
    }

    [Fact]
    public async Task SignInPage_AfterAFailedSignIn_SaysSo()
    {
        // Act
        var (response, body) = await GetAsync("/Login?failed=true", Browser);

        // Assert
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("role=\"alert\"", body, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("geometry/triangulate", """{"points":[null,{"x":1,"y":1},{"x":2,"y":1}]}""")]
    [InlineData("geostream/events", """{"events":[null]}""")]
    [InlineData("network/route", """{"nodes":[null],"edges":[],"startNodeId":1,"endNodeId":2}""")]
    [InlineData("overlay/spatial-join", """{"points":[{"id":1,"x":1,"y":1}],"zones":[{"id":1,"ring":[null]}]}""")]
    [InlineData("catrisk/simulate", """{"locations":[null]}""")]
    public async Task NullInsideAList_IsABadRequest_NotAServerError(string endpoint, string json)
    {
        // Arrange
        await using var f = new PortfolioAppFactory();
        using var content = new StringContent(json, Encoding.UTF8, "application/json");

        // Act
        var response = await f.Client().PostAsync("/api/v1/" + endpoint, content, TestContext.Current.CancellationToken);
        var body = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);

        // Assert
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("must not contain null", body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task ReverseGeocoding_WithoutAPosition_IsABadRequest_AndCallsNoOne()
    {
        // Arrange
        await using var f = new PortfolioAppFactory();

        // Act
        var response = await f.Client().GetAsync("/api/v1/geocoding/reverse", TestContext.Current.CancellationToken);

        // Assert
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(0, f.ArcGisAttempts("IReverseGeocodingService"));
    }
}
