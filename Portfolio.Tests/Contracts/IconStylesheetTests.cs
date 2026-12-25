using System.Text.RegularExpressions;

namespace Portfolio.Tests.Contracts;

/// <summary>Every Font Awesome icon a page or script names is in <c>css/icons.css</c>.</summary>
/// <remarks>
/// The site links <c>icons.css</c>, the few rules it needs, and not Font Awesome's whole stylesheet. An icon that is
/// missing there would show as an empty space and nothing else would fail. <c>tools/icons.py</c> writes the file.
/// </remarks>
public class IconStylesheetTests
{
    private static readonly string WebProject =
        Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "Portfolio.Web"));

    private static readonly Regex IconName = new(@"(?<![\w-])fa-[a-z0-9-]+");

    private static IEnumerable<string> Sources() =>
        Directory.EnumerateFiles(Path.Combine(WebProject, "Pages"), "*.cshtml", SearchOption.AllDirectories)
            .Concat(Directory.EnumerateFiles(Path.Combine(WebProject, "wwwroot", "js"), "*.js", SearchOption.AllDirectories));

    [Fact]
    public void EveryIconInUse_IsInTheIconStylesheet()
    {
        // Arrange
        var stylesheet = File.ReadAllText(Path.Combine(WebProject, "wwwroot", "css", "icons.css"));
        var used = Sources()
            .SelectMany(file => IconName.Matches(File.ReadAllText(file)).Select(match => match.Value))
            .Distinct()
            .ToList();

        // Act
        var missing = used
            .Where(name => !Regex.IsMatch(stylesheet, $@"\.{Regex.Escape(name)}(?![\w-])"))
            .Order()
            .ToList();

        // Assert
        Assert.Contains("fa-trash", used); // the scan really covered the pages and scripts
        Assert.True(missing.Count == 0, "Run python3 tools/icons.py, these icons are not in css/icons.css: " + string.Join(", ", missing));
    }
}
