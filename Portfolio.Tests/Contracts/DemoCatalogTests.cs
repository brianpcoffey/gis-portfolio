using System.Xml.Linq;
using Portfolio.Web.Demos;

namespace Portfolio.Tests.Contracts;

/// <summary>
/// The demo list, the pages, the drawings and the sitemap are kept by hand in four places. These tests read the source
/// files, so a demo that is added or renamed in one of them only is noticed.
/// </summary>
public class DemoCatalogTests
{
    private const string Origin = "https://gis.brianpcoffey.com";

    private static readonly string WebProject =
        Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "Portfolio.Web"));

    private static string[] Slugs => [.. DemoCatalog.All.Select(demo => demo.Slug).Order(StringComparer.Ordinal)];

    [Fact]
    public void All_HasOneEntryForEveryDemoFolder()
    {
        // Act
        var folders = Directory.EnumerateDirectories(Path.Combine(WebProject, "Pages", "Projects"))
            .Select(folder => Path.GetFileName(folder))
            .Order(StringComparer.Ordinal);

        // Assert
        Assert.Equal(folders, Slugs);
    }

    [Fact]
    public void All_HasADrawingForEveryDemo()
    {
        // Act
        var drawings = XDocument.Load(Path.Combine(WebProject, "wwwroot", "img", "demos.svg"))
            .Descendants()
            .Where(element => element.Name.LocalName == "symbol")
            .Select(symbol => (string?)symbol.Attribute("id"))
            .Order(StringComparer.Ordinal);

        // Assert
        Assert.Equal(drawings, Slugs);
    }

    [Fact]
    public void Sitemap_ListsEveryPublicDemoPage()
    {
        // Arrange: the Plant Operations demo itself needs a sign-in, so only its details page is listed.
        var expected = DemoCatalog.All
            .SelectMany(demo => new[] { demo.Url, demo.DetailsUrl })
            .Where(url => url != DemoCatalog.Find("PlantOperationsDashboard").Url)
            .Order(StringComparer.Ordinal);

        // Act
        var listed = XDocument.Load(Path.Combine(WebProject, "wwwroot", "sitemap.xml"))
            .Descendants()
            .Where(element => element.Name.LocalName == "loc")
            .Select(loc => loc.Value)
            .ToList();

        // Assert
        Assert.All(listed, address => Assert.StartsWith(Origin + "/", address, StringComparison.Ordinal));
        Assert.Equal(
            expected,
            listed.Select(address => address[Origin.Length..])
                .Where(path => path.StartsWith("/Projects/", StringComparison.Ordinal))
                .Order(StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("/Projects/Terrain/Index", "Terrain")]
    [InlineData("/Projects/Terrain/Details", "Terrain")]
    [InlineData("/Projects/Index", null)]
    [InlineData("/Projects/Unknown/Index", null)]
    [InlineData("/Index", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void ForPage_GivesTheDemoOfItsTwoPagesOnly(string? page, string? slug)
    {
        // Act
        var demo = DemoCatalog.ForPage(page);

        // Assert
        Assert.Equal(slug, demo?.Slug);
    }
}
