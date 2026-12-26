using System.Text.RegularExpressions;

namespace Portfolio.Tests.Contracts;

/// <summary>No stylesheet puts <c>:has()</c> inside <c>:has()</c>.</summary>
/// <remarks>
/// CSS doesn't allow it, and inside <c>:is()</c> a browser drops that part without a word. The switches of the site once
/// lost their moving pill this way: the choice changed, and the picture still showed the old one.
/// </remarks>
public class StylesheetSelectorTests
{
    private static readonly string Styles =
        Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "Portfolio.Web", "wwwroot", "css"));

    private static readonly Regex Comment = new(@"/\*.*?\*/", RegexOptions.Singleline);

    private static IEnumerable<string> NestedIn(string css)
    {
        const string opening = ":has(";
        for (var at = css.IndexOf(opening, StringComparison.Ordinal); at >= 0; at = css.IndexOf(opening, at + 1, StringComparison.Ordinal))
        {
            var depth = 1;
            var end = at + opening.Length;
            for (; end < css.Length && depth > 0; end++)
                depth += css[end] == '(' ? 1 : css[end] == ')' ? -1 : 0;

            if (css.IndexOf(opening, at + 1, end - at - 1, StringComparison.Ordinal) >= 0)
                yield return css[at..end];
        }
    }

    [Fact]
    public void NoStylesheet_NestsHasInHas()
    {
        // Arrange
        var files = Directory.EnumerateFiles(Styles, "*.css", SearchOption.AllDirectories).ToList();

        // Act
        var nested = files
            .SelectMany(file => NestedIn(Comment.Replace(File.ReadAllText(file), "")).Select(part => $"{Path.GetFileName(file)}: {part}"))
            .ToList();

        // Assert
        Assert.Contains(files, file => Path.GetFileName(file) == "site.css"); // the scan really covered the stylesheets
        Assert.Empty(nested);
    }

    [Fact]
    public void TheScan_FindsANestedHas()
    {
        // Assert
        Assert.Single(NestedIn(".a:has(> .b:is(.c, :has(.d))) .e:has(.f) {}"));
        Assert.Empty(NestedIn(".a:has(.b) .c:has(.d) {}"));
    }
}
