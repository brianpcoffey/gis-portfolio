/**
 * api-fetch.js
 * Shared, authentication-aware fetch helpers for all portfolio frontend pages.
 * Loaded globally via _Layout.cshtml after api-config.js and before page scripts.
 *
 * Every same-origin request carries "X-Requested-With: XMLHttpRequest" (unless the caller set one). The server
 * requires it on state-changing /api calls that carry an identity cookie (ApiRequestHeaderMiddleware): a
 * cross-site page cannot add the header without a CORS preflight, which the API never grants. Always call the API
 * through apiFetch or the helpers below; a raw fetch() to /api would be answered 403 on POST/PUT/PATCH/DELETE.
 *
 * Globals exposed:
 *   window.apiFetch(url, options)          — base helper; redirects to /Login on 401
 *   window.apiGet(url)                     — GET, returns parsed JSON or throws
 *   window.apiPost(url, body)              — POST JSON body, returns parsed JSON or throws
 *   window.apiPut(url, body)               — PUT JSON body, returns parsed JSON or throws
 *   window.apiDelete(url)                  — DELETE, returns true on success or 404, otherwise throws
 *   window.apiPostForm(url, formData)      — POST multipart/form-data, returns parsed JSON or throws
 *   window.getApiError(response)           — extracts error message string from an error Response
 *   window.fetchWithAuth(url, options)     — alias of apiFetch; no current callers
 */
(function (global) {
    "use strict";

    var REQUESTED_WITH = "X-Requested-With";

    // True for a relative URL or one on this page's origin. A URL that cannot be parsed is left for fetch to reject.
    function isSameOrigin(url) {
        try {
            return new global.URL(url, global.location.href).origin === global.location.origin;
        } catch (e) {
            return true;
        }
    }

    function isRequest(input) {
        return typeof global.Request === "function" && input instanceof global.Request;
    }

    /**
     * Core fetch wrapper.
     * - On 401: redirects the whole page to /Login?returnUrl=<current path>,
     *   unless options.redirectOn401 === false (pages valid for anonymous visitors).
     * - options.timeoutMs aborts the request after that many milliseconds.
     * - redirectOn401 and timeoutMs are stripped before fetch is called.
     * - Adds X-Requested-With: XMLHttpRequest to same-origin requests (see the file header).
     * - Returns the raw Response so callers can inspect status before parsing.
     *
     * @param {string|URL|Request} url
     * @param {RequestInit} [options]
     * @returns {Promise<Response>}
     */
    function apiFetch(url, options) {
        // Copy so the caller's object is untouched, then strip the custom keys before fetch.
        var opts = Object.assign({}, options || {});
        var redirectOn401 = opts.redirectOn401 !== false;
        var timeoutMs = opts.timeoutMs;
        delete opts.redirectOn401;
        delete opts.timeoutMs;

        // Always send cookies so authentication and anonymous-identity cookies travel with each request.
        if (!opts.credentials) {
            opts.credentials = "same-origin";
        }

        // Second CSRF layer: the server requires this header on state-changing calls that carry an identity cookie.
        // Set on every same-origin request, whatever the method and body (apiPostForm's multipart upload included);
        // new Headers() accepts a plain object, an array or a Headers instance. Never added to a cross-origin URL,
        // where a custom header would force a preflight. A Request is judged by its own URL, and when options.headers
        // is absent its headers are the starting point (fetch(request, { headers }) would otherwise replace them).
        if (isSameOrigin(isRequest(url) ? url.url : url)) {
            var headers = new Headers(opts.headers || (isRequest(url) ? url.headers : undefined));
            if (!headers.has(REQUESTED_WITH)) {
                headers.set(REQUESTED_WITH, "XMLHttpRequest");
            }
            opts.headers = headers;
        }

        var timer = null;
        var onCallerAbort = null;
        var callerSignal = null;
        function settle() {
            if (timer) { clearTimeout(timer); }
            if (onCallerAbort && callerSignal) { callerSignal.removeEventListener("abort", onCallerAbort); }
        }
        if (typeof timeoutMs === "number" && timeoutMs > 0 && typeof global.AbortController === "function") {
            var controller = new global.AbortController();
            callerSignal = opts.signal;
            if (callerSignal) {
                // Honour a caller-supplied signal as well as the timeout.
                if (callerSignal.aborted) { controller.abort(callerSignal.reason); }
                else {
                    onCallerAbort = function () { controller.abort(callerSignal.reason); };
                    callerSignal.addEventListener("abort", onCallerAbort, { once: true });
                }
            }
            opts.signal = controller.signal;
            timer = setTimeout(function () {
                controller.abort(new global.DOMException("Request timed out.", "TimeoutError"));
            }, timeoutMs);
        }

        return fetch(url, opts).then(function (res) {
            settle();
            if (res.status === 401 && redirectOn401) {
                var returnUrl = encodeURIComponent(
                    global.location.pathname + global.location.search
                );
                global.location.href = "/Login?returnUrl=" + returnUrl;
                // Return a never-resolving promise so calling code halts
                // while the redirect is in progress.
                return new Promise(function () {});
            }
            return res;
        }, function (err) {
            settle();
            // A browser's own words for a lost connection ("Failed to fetch", "Load failed") tell a visitor nothing.
            throw err instanceof TypeError ? new Error(global.navigator.onLine === false ? OFFLINE : UNREACHABLE, { cause: err }) : err;
        });
    }

    var OFFLINE = "You\u2019re offline. Please check your connection and try again.";
    var UNREACHABLE = "The server can\u2019t be reached. Please try again in a moment.";
    var SERVER_PROBLEM = "The server has a problem. Please try again in a moment.";

    var TOO_MANY_REQUESTS = "Too many requests. Please wait a minute and try again.";

    /**
     * Extracts a human-readable error message from an error Response.
     * 429 returns a dedicated rate-limit message. Otherwise parses JSON and returns
     * body.error, then the ProblemDetails detail, then title; falls back to a generic message.
     *
     * @param {Response} response
     * @returns {Promise<string>}
     */
    function getApiError(response) {
        if (response.status === 429) {
            return Promise.resolve(TOO_MANY_REQUESTS);
        }
        return response.json()
            .then(function (body) {
                return (body && (body.error || body.detail || body.title)) || "An unexpected error occurred.";
            })
            .catch(function () {
                return response.status >= 500 ? SERVER_PROBLEM : "An unexpected error occurred (HTTP " + response.status + ").";
            });
    }

    function apiGet(url) {
        return apiFetch(url).then(function (res) {
            if (!res.ok) {
                return getApiError(res).then(function (msg) { throw new Error(msg); });
            }
            return res.json();
        });
    }

    function apiPost(url, body) {
        return apiFetch(url, {
            method  : "POST",
            headers : { "Content-Type": "application/json" },
            body    : JSON.stringify(body)
        }).then(function (res) {
            if (!res.ok) {
                return getApiError(res).then(function (msg) { throw new Error(msg); });
            }
            return res.json();
        });
    }

    function apiPut(url, body) {
        return apiFetch(url, {
            method  : "PUT",
            headers : { "Content-Type": "application/json" },
            body    : JSON.stringify(body)
        }).then(function (res) {
            if (!res.ok) {
                return getApiError(res).then(function (msg) { throw new Error(msg); });
            }
            return res.json();
        });
    }

    function apiDelete(url) {
        return apiFetch(url, { method: "DELETE" }).then(function (res) {
            if (!res.ok && res.status !== 404) {
                return getApiError(res).then(function (msg) { throw new Error(msg); });
            }
            return true;
        });
    }

    // Do not set Content-Type: the browser adds it, with the multipart boundary.
    function apiPostForm(url, formData) {
        return apiFetch(url, {
            method : "POST",
            body   : formData
        }).then(function (res) {
            if (!res.ok) {
                return getApiError(res).then(function (msg) { throw new Error(msg); });
            }
            return res.json();
        });
    }

    global.apiFetch      = apiFetch;
    global.apiGet        = apiGet;
    global.apiPost       = apiPost;
    global.apiPut        = apiPut;
    global.apiDelete     = apiDelete;
    global.apiPostForm   = apiPostForm;
    global.getApiError   = getApiError;

    global.fetchWithAuth = apiFetch;

}(window));
