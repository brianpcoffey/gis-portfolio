using System.Text.RegularExpressions;
using Microsoft.Playwright;
using Portfolio.E2E.Infrastructure;

namespace Portfolio.E2E.Tests;

/// <summary>
/// Controls that once looked dead although nothing failed: a switch whose pill stayed on the old choice, a button that
/// brought the same scene again, buttons that waited for a choice nobody had asked for, and a press during an animation.
/// </summary>
public sealed class DemoControlTests(E2EHost host) : BrowserTestBase(host)
{
    // How far the pill of a switch stands from the choice it belongs to, in pixels.
    private const string PillOffset =
        """
        input => {
            const track = input.closest('.segments'), choice = input.closest('.segments > *').getBoundingClientRect();
            const pill = getComputedStyle(track, '::before');
            const left = track.getBoundingClientRect().left + parseFloat(pill.left) + parseFloat(pill.width) * parseFloat(pill.translate) / 100;
            return Math.abs(left - choice.left);
        }
        """;

    [E2ETheory]
    [InlineData("/Projects/Network", "#algoDijkstra", "#algoAstar")]
    [InlineData("/Projects/Change", "#changeModeManual", "#changeModeOtsu")]
    public async Task Switch_WhenAChoiceIsPressed_MovesItsPillThere(string path, string second, string first)
    {
        // Arrange
        await StartAsync();
        await Loader.LoadAsync(PageCatalog.Find(path));

        foreach (var choice in new[] { second, first })
        {
            // Act
            await Page.Locator($"label:has({choice})").ClickAsync();

            // Assert
            await Assertions.Expect(Page.Locator(choice)).ToBeCheckedAsync();
            await Page.WaitForFunctionAsync($"selector => ({PillOffset})(document.querySelector(selector)) < 4", choice);
        }

        Session.AssertClean();
    }

    [E2EFact]
    public async Task ChangeDetection_NewSceneAndTheLargestSize_AreDetectedWithoutUploadingThem()
    {
        // Arrange
        await StartAsync();
        var uploads = new List<int>();
        Page.Request += (_, request) =>
        {
            if (request.Url.EndsWith("/change/detect", StringComparison.Ordinal)) uploads.Add(request.PostData?.Length ?? 0);
        };
        await Loader.LoadAsync(PageCatalog.Find("/Projects/Change"));
        await Page.WaitForFunctionAsync("() => document.getElementById('changeSummary').textContent.includes('scene')");
        const string picture = "() => document.getElementById('changeMaskCanvas').toDataURL()";
        var before = await Page.EvaluateAsync<string>(picture);

        // Act
        await Page.Locator("#changeSceneBtn").ClickAsync();
        await Page.WaitForFunctionAsync($"before => ({picture})() !== before", before);
        await Page.Locator("#changeRunBtn").ClickAsync();
        await Assertions.Expect(Page.Locator("#changeKpiRecovered")).ToHaveTextAsync("4 of 4");
        await Page.Locator("#changeSize").SelectOptionAsync("512");
        await Assertions.Expect(Page.Locator("#changeSummary")).ToContainTextAsync("512 x 512");
        await Page.Locator("#changeRunBtn").ClickAsync();

        // Assert
        await Assertions.Expect(Page.Locator("#changeKpiRecovered")).ToHaveTextAsync("4 of 4");
        Assert.Equal(2, uploads.Count);
        Assert.All(uploads, size => Assert.InRange(size, 1, 1000));
        Session.AssertClean();
    }

    [E2EFact]
    public async Task Outage_ProposeRestorationWithNothingChosen_PlacesAnExampleAndPlansAroundIt()
    {
        // Arrange
        await StartAsync();
        await Loader.LoadAsync(PageCatalog.Find("/Projects/Outage"));

        // Act
        await Page.Locator("#outageRestoreBtn").ClickAsync();

        // Assert
        await Assertions.Expect(Page.Locator("#outagePlan .badge").First).ToBeVisibleAsync();
        await Assertions.Expect(Page.Locator("#outageFault")).Not.ToHaveValueAsync("");
        await Assertions.Expect(Page.Locator("#outageKpiRestored")).ToHaveTextAsync(new Regex("^[1-9]"));
        Session.AssertClean();
    }

    [E2EFact]
    public async Task Press_WhileTheLookIsStillChanging_ReachesTheControlUnderIt()
    {
        // Arrange
        await StartAsync();
        await Loader.LoadAsync(PageCatalog.Find("/Projects/Terrain"));
        var tab = await Page.Locator(".tabs a").Nth(1).BoundingBoxAsync();
        Assert.NotNull(tab);

        // Act
        await Page.Locator("#themeToggle").ClickAsync();
        await Page.WaitForFunctionAsync("() => document.documentElement.classList.contains('theming') && document.getAnimations().length > 0");
        await Page.Mouse.ClickAsync(tab.X + tab.Width / 2, tab.Y + tab.Height / 2);

        // Assert
        await Page.WaitForURLAsync("**/Projects/Terrain/Details");
        Session.AssertClean();
    }

    // The demos whose main button needs data that the page fetches first.
    [E2ETheory]
    [InlineData("/Projects/Change", "**/change/scene*", "#changeRunBtn", "#changeKpiRecovered")]
    [InlineData("/Projects/CatRisk", "**/catrisk/book", "#catRunBtn", "#catKpiPml")]
    [InlineData("/Projects/Outage", "**/outage/network", "#outageRestoreBtn", "#outageKpiRestored")]
    public async Task MainButton_PressedBeforeThePagesDataIsThere_RunsOnceItIs(string path, string data, string button, string result)
    {
        // Arrange: the data waits until the button has been pressed.
        await StartAsync();
        var pressed = new TaskCompletionSource();
        await Page.RouteAsync(data, async route =>
        {
            await pressed.Task;
            await route.FallbackAsync();
        });
        await Page.GotoAsync(path);

        // Act: the button is dimmed and says so (aria-disabled), hence Force.
        await Page.Locator(button).ClickAsync(new LocatorClickOptions { Force = true });
        pressed.SetResult();

        // Assert
        await Assertions.Expect(Page.Locator(result)).ToHaveTextAsync(new Regex("[0-9]"));
        Session.AssertClean();
    }

    [E2EFact]
    public async Task StateExplorer_CompareMode_WorksBeforeTheDataIsThere()
    {
        // Arrange
        await StartAsync();
        Host.RequireCdn();
        var pressed = new TaskCompletionSource();
        await Page.RouteAsync("**/api/v1/features", async route =>
        {
            await pressed.Task;
            await route.FallbackAsync();
        });
        await Page.GotoAsync("/Projects/StateExplorer");

        // Act
        await Page.Locator("#btnCompareMode").ClickAsync();

        // Assert
        await Assertions.Expect(Page.Locator("#btnCompareMode")).ToContainTextAsync("(0)");
        pressed.SetResult();
        await Assertions.Expect(Page.Locator("#stateNames option").First).ToBeAttachedAsync();
        await Assertions.Expect(Page.Locator("#btnCompareMode")).ToContainTextAsync("(0)");
    }
}
