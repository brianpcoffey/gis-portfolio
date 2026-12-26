using Microsoft.AspNetCore.Diagnostics;

namespace Portfolio.Web.Infrastructure;

/// <summary>Decides which failed requests are answered with the /Error page.</summary>
internal static class ErrorPage
{
    /// <summary>True for a page opened in a browser: it accepts HTML and is not an API address.</summary>
    internal static bool AppliesTo(HttpContext context) =>
        !context.Request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase) &&
        context.Request.Headers.Accept.ToString().Contains("text/html", StringComparison.OrdinalIgnoreCase);

    /// <summary>True while the /Error page itself is being produced for a failed request.</summary>
    internal static bool IsBeingShown(HttpContext context) =>
        context.Features.Get<IStatusCodeReExecuteFeature>() is not null;
}
