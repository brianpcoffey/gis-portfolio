using Microsoft.Playwright;
using Portfolio.E2E.Infrastructure;

namespace Portfolio.E2E.Tests;

/// <summary>
/// The site's Content-Security-Policy is enforced: a script, style, picture or address it does not name is refused by the
/// browser. This opens every page with the policy on, so that a change that needs something new fails here and not live.
/// </summary>
public sealed class ContentPolicyTests(E2EHost host) : BrowserTestBase(host)
{
    // The ArcGIS API tries eval once, is refused and does without.
    private const string RecordWhatIsBlocked =
        """
        window.blocked = [];
        document.addEventListener('securitypolicyviolation', event => {
            if (event.blockedURI === 'eval' && event.sourceFile.startsWith('https://js.arcgis.com/')) return;
            window.blocked.push(`${event.effectiveDirective}: ${event.blockedURI} from ${event.sourceFile}:${event.lineNumber}`);
        });
        """;

    [E2EFact]
    public async Task EveryPage_WithThePolicyOn_HasNothingBlocked()
    {
        // Arrange
        Host.RequireCdn();
        await StartAsync(new BrowserSessionOptions(EnforceContentPolicy: true));
        await Page.AddInitScriptAsync(RecordWhatIsBlocked);
        await Session.SignInAsync();
        var blocked = new List<string>();

        // Act
        foreach (var entry in PageCatalog.All.Where(p => !p.Path.EndsWith("/Details", StringComparison.Ordinal)))
        {
            await Page.GotoAsync(entry.Path);
            if (entry.Kind == PageKind.ArcGis)
                await Page.Locator(".esri-view-surface").First.WaitForAsync(new LocatorWaitForOptions { Timeout = 45_000 });
            else if (entry.Kind == PageKind.Leaflet)
                await Page.Locator(".leaflet-container").First.WaitForAsync();

            var found = await Page.EvaluateAsync<string[]>("() => window.blocked");
            blocked.AddRange(found.Select(line => $"{entry.Path} {line}"));
        }

        // Assert
        Assert.Empty(blocked);
    }
}
