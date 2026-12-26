using System.Security.Cryptography;

namespace Portfolio.Web.Middleware
{
    /// <summary>Emits security headers on every response, including static files and error responses.</summary>
    /// <remarks>
    /// Runs early in the pipeline so headers are present before any downstream middleware begins
    /// writing the response body.
    /// </remarks>
    public class SecurityHeadersMiddleware
    {
        /// <summary><see cref="HttpContext.Items"/> key holding the per-request CSP nonce.</summary>
        public const string NonceItemKey = "csp-nonce";

        private const string PermissionsPolicy =
            "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()";

        // Nothing about scripts or styles: no framing, no <base> tag, no plugins.
        private const string BaselinePolicy = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'";

        private readonly RequestDelegate _next;

        public SecurityHeadersMiddleware(RequestDelegate next)
        {
            _next = next;
        }

        public Task InvokeAsync(HttpContext context)
        {
            var headers = context.Response.Headers;

            // Prevent MIME-type sniffing.
            headers["X-Content-Type-Options"] = "nosniff";
            // Clickjacking protection (legacy header, still honoured by older browsers).
            headers["X-Frame-Options"] = "DENY";
            // Limit referrer leakage to cross-origin destinations.
            headers["Referrer-Policy"] = "strict-origin-when-cross-origin";

            // Only this site's own scripts and styles run: every <script>/<style> carries the nonce that
            // CspNonceTagHelper stamps, so markup that someone manages to inject stays inert.
            // Lowercase hex (128 bits): valid CSP nonce characters that Razor never HTML-encodes,
            // so the header value and the rendered attribute are byte-identical (base64 '+' became &#x2B;).
            var nonce = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
            context.Items[NonceItemKey] = nonce;
            // Scalar, the API reference, brings inline scripts and styles without a nonce.
            headers["Content-Security-Policy"] =
                context.Request.Path.StartsWithSegments("/scalar") ? BaselinePolicy : BuildPolicy(nonce);
            headers["Reporting-Endpoints"] = "csp=\"/csp-report\"";
            headers["Permissions-Policy"] = PermissionsPolicy;
            headers["Cross-Origin-Opener-Policy"] = "same-origin";
            headers["Cross-Origin-Resource-Policy"] = "same-origin";

            // API responses that did not choose their own caching (e.g. via [ResponseCache])
            // carry per-request or personal data: never store them.
            if (context.Request.Path.StartsWithSegments("/api"))
            {
                context.Response.OnStarting(static state =>
                {
                    var response = (HttpResponse)state;
                    if (!response.Headers.ContainsKey("Cache-Control"))
                    {
                        response.Headers["Cache-Control"] = "no-store";
                    }
                    return Task.CompletedTask;
                }, context.Response);
            }

            return _next(context);
        }

        // 'wasm-unsafe-eval' lets the ArcGIS maps compile their WebAssembly; it does not allow eval.
        private static string BuildPolicy(string nonce) =>
            "default-src 'self'; " +
            $"script-src 'self' 'nonce-{nonce}' https://js.arcgis.com https://unpkg.com/leaflet@1.9.4/ 'wasm-unsafe-eval'; " +
            "script-src-attr 'none'; " +
            $"style-src 'self' 'nonce-{nonce}' https://js.arcgis.com https://unpkg.com/leaflet@1.9.4/; " +
            "style-src-attr 'unsafe-inline'; " +
            "img-src 'self' data: blob: https://*.arcgis.com https://*.arcgisonline.com https://tile.openstreetmap.org " +
            "https://*.tile.openstreetmap.org https://*.googleusercontent.com https://developers.google.com https://unpkg.com/leaflet@1.9.4/; " +
            "font-src 'self' data: https://js.arcgis.com https://*.arcgis.com; " +
            "connect-src 'self' https://*.arcgis.com https://*.arcgisonline.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org; " +
            "worker-src 'self' blob:; child-src 'self' blob:; frame-src 'none'; object-src 'none'; " +
            "base-uri 'self'; form-action 'self'; manifest-src 'self'; frame-ancestors 'none'; " +
            "report-uri /csp-report; report-to csp";
    }
}
