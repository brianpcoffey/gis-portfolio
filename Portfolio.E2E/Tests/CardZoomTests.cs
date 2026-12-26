using Portfolio.E2E.Infrastructure;

namespace Portfolio.E2E.Tests;

/// <summary>
/// A demo's card opens into its page and the back button closes the page into its card again (zoom.js): the browser
/// plays both, the list stands where the visitor left it, and nothing of the movement stays behind on the page.
/// </summary>
public sealed class CardZoomTests(E2EHost host) : BrowserTestBase(host)
{
    private const string Card = "a.tile[href='/Projects/CatRisk']";

    // Notes every way the change of pages took. It has to survive the change, so it lives in the tab's storage.
    private const string Recorder =
        """
        addEventListener('pagereveal', () => setTimeout(() => {
            const kind = ['opens', 'closes'].filter(name => document.documentElement.classList.contains(name)).join();
            sessionStorage.setItem('e2eWays', (sessionStorage.getItem('e2eWays') || '') + '[' + kind + ']');
        }));
        """;

    [E2EFact]
    public async Task Card_OpenedAndClosedWithTheBackButton_ReturnsToTheSamePlaceInTheList()
    {
        // Arrange
        await StartAsync();
        await Page.AddInitScriptAsync(Recorder);
        await Page.GotoAsync("/Projects");
        await Page.Locator(Card).ScrollIntoViewIfNeededAsync();

        // Act
        await Page.Locator(Card).ClickAsync();
        await Page.WaitForURLAsync("**/Projects/CatRisk");
        await WaitForChangeOfPagesAsync(2);
        var left = await Page.EvaluateAsync<double>("() => JSON.parse(sessionStorage.getItem('zoomAt /Projects'))");
        await Page.Locator(".back").ClickAsync();
        await Page.WaitForURLAsync("**/Projects");
        await WaitForChangeOfPagesAsync(3);

        // Assert
        Assert.True(left > 0, "the card should be below the first screen, so there is a place to come back to");
        Assert.InRange(await Page.EvaluateAsync<double>("() => scrollY"), left - 2, left + 2);
        Assert.Equal("[][opens][closes]", await Page.EvaluateAsync<string>("() => sessionStorage.getItem('e2eWays')"));
        Assert.Equal(0, await Page.Locator("[style*='view-transition']").CountAsync());
        Session.AssertClean();
    }

    // The page has appeared (each one adds a pair of brackets) and its movement has ended.
    private Task WaitForChangeOfPagesAsync(int pages) =>
        Page.WaitForFunctionAsync(
            "pages => (sessionStorage.getItem('e2eWays') || '').split('[').length === pages + 1 && !document.documentElement.classList.contains('zooms')",
            pages);
}
