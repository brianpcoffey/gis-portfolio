using Microsoft.Playwright;
using Portfolio.E2E.Infrastructure;

namespace Portfolio.E2E.Tests;

/// <summary>
/// Nothing on the demos is cut off: no text ends in dots or behind an edge, no menu is narrower than its choice, and the
/// main button of a demo is in view although its panel is higher than a laptop's window.
/// </summary>
public sealed class CutOffTests(E2EHost host) : BrowserTestBase(host)
{
    // A small laptop, a tablet on its side (the narrowest window with panels at the sides) and a small phone.
    private static readonly (int Width, int Height)[] Viewports = [(1280, 680), (1024, 700), (360, 740)];

    // Runs in the page and returns what is cut off, one line each.
    private const string FindCutOff =
        """
        () => {
            const problems = [];
            const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/)[0] : '');
            const shorten = text => text.replace(/\s+/g, ' ').trim().slice(0, 40);
            const pen = document.createElement('canvas').getContext('2d');
            // Not the page's own: the maps themselves, what is only for screen readers, and drawings.
            const foreign = 'script, style, noscript, option, .visually-hidden, .leaflet-pane, .esri-view, svg, svg *';

            for (const el of document.body.querySelectorAll('*')) {
                if (el.closest(foreign) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
                const style = getComputedStyle(el);

                if (style.textOverflow === 'ellipsis' && el.tagName !== 'SELECT' && el.scrollWidth > el.clientWidth + 1)
                    problems.push(`${name(el)}: "${shorten(el.textContent)}" ends in dots`);

                if (el.tagName === 'SELECT' && el.selectedOptions[0]) {
                    pen.font = style.font;
                    const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
                    const text = el.selectedOptions[0].text;
                    if (pen.measureText(text).width > room + 2) problems.push(`${name(el)}: "${shorten(text)}" is wider than the menu`);
                }

                for (const node of el.childNodes) {
                    if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
                    const range = document.createRange();
                    range.selectNodeContents(node);
                    const text = range.getBoundingClientRect();
                    for (let box = el; box && box !== document.body; box = box.parentElement) {
                        const { overflowX, overflowY, position } = getComputedStyle(box);
                        if (/auto|scroll/.test(overflowX + overflowY)) break; // it can be scrolled to
                        const edge = box.getBoundingClientRect();
                        if (edge.width > 2 && edge.height > 2 &&
                            (/hidden|clip/.test(overflowX) && (text.left < edge.left - 2 || text.right > edge.right + 2) ||
                             /hidden|clip/.test(overflowY) && (text.top < edge.top - 2 || text.bottom > edge.bottom + 2))) {
                            problems.push(`${name(el)}: "${shorten(node.textContent)}" is cut by ${name(box)}`);
                            break;
                        }
                        if (position === 'fixed') break;
                    }
                }
            }

            // On a wide window the panel with the controls stays at the side and scrolls by itself: its main button is always there.
            const panel = document.querySelector('.sheet-left, .spatial-compute-page .col-lg-4:first-child > .card');
            const button = panel?.querySelector('.btn-accent');
            if (button && innerWidth >= 992 && button.checkVisibility()) {
                const edge = panel.getBoundingClientRect(), at = button.getBoundingClientRect();
                if (at.top < edge.top || at.bottom > edge.bottom) problems.push(`${name(button)}: "${shorten(button.textContent)}" is outside its panel`);
            }
            return problems;
        }
        """;

    /// <summary>The 18 demos and the profile.</summary>
    public static TheoryData<string> Demos =>
        [.. PageCatalog.DemoNames.Select(name => $"/Projects/{name}"), "/Account/Profile"];

    [E2ETheory]
    [MemberData(nameof(Demos))]
    public async Task Demo_OnALaptopATabletAndAPhone_CutsNothingOff(string path)
    {
        // Arrange
        await StartAsync(new BrowserSessionOptions(ColorScheme.Light, Viewports[0].Width, Viewports[0].Height));
        await Loader.LoadAsync(PageCatalog.Find(path));
        var problems = new List<string>();

        // Act
        foreach (var (width, height) in Viewports)
        {
            await Page.SetViewportSizeAsync(width, height);
            var found = await FindCutOffAsync();
            problems.AddRange(found.Select(problem => $"{width} px: {problem}"));
        }

        // Assert
        Assert.True(problems.Count == 0, $"{path} cuts something off:{Environment.NewLine}  - {string.Join(Environment.NewLine + "  - ", problems)}");
    }

    [E2EFact]
    public async Task Message_OnAMapDemo_CoversNeitherThePanelsNorTheirButtons()
    {
        // Arrange
        await StartAsync(new BrowserSessionOptions(ColorScheme.Light, 1280, 680));
        await Loader.LoadAsync(PageCatalog.Find("/Projects/HomeFinder"));

        // Act
        await Page.EvaluateAsync("() => showToast('A message that is long enough to need more than one line on this map.', 'warning')");
        await Assertions.Expect(Page.Locator(".toast")).ToBeVisibleAsync();

        // Assert
        var message = await Page.Locator(".toast").BoundingBoxAsync();
        var left = await Page.Locator(".sheet-left").BoundingBoxAsync();
        var right = await Page.Locator(".sheet-right").BoundingBoxAsync();
        Assert.NotNull(message);
        Assert.NotNull(left);
        Assert.NotNull(right);
        Assert.InRange(message.X, left.X + left.Width, right.X - message.Width);
    }

    /// <summary>What is cut off once the page has settled: it gets up to two seconds to react to a new size of the window.</summary>
    private async Task<string[]> FindCutOffAsync()
    {
        for (var attempt = 1; ; attempt++)
        {
            await Loader.WaitForFramesAsync();
            var found = await Page.EvaluateAsync<string[]>(FindCutOff);
            if (found.Length == 0 || attempt == 20)
                return found;

            await Task.Delay(100);
        }
    }
}
