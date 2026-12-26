using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Portfolio.Web.Pages;

public class LoginModel : PageModel
{
    [BindProperty(SupportsGet = true)]
    public string? ReturnUrl { get; set; }

    /// <summary>True when Google sent the visitor back without signing them in.</summary>
    [BindProperty(SupportsGet = true)]
    public bool Failed { get; set; }

    public IActionResult OnGet(string? handler)
    {
        if (handler == "Google")
        {
            var redirectUrl = Url.IsLocalUrl(ReturnUrl) ? ReturnUrl : "/";

            var properties = new AuthenticationProperties
            {
                RedirectUri = redirectUrl
            };

            return Challenge(properties, "Google");
        }

        return Page();
    }
}
