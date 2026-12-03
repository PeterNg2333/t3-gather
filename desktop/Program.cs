using System.IO;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

internal static class Program
{
    private const string AppTitle = "T3 Gather";
    private const string SiteHost = "t3-gather.example";

    [STAThread]
    private static void Main()
    {
        using var instance = new Mutex(false, @"Local\T3Gather.Desktop", out var firstInstance);
        if (!firstInstance)
        {
            return;
        }

        var site = Path.Combine(AppContext.BaseDirectory, "site");
        if (!File.Exists(Path.Combine(site, "index.html")))
        {
            MessageBox.Show("Keep the published site folder next to T3Gather.exe.", AppTitle,
                MessageBoxButton.OK, MessageBoxImage.Error);
            return;
        }

        var app = new Application();
        using var browser = new WebView2();
        var window = new Window
        {
            Title = AppTitle,
            Width = 480,
            Height = 640,
            MinWidth = 320,
            MinHeight = 240,
            WindowStartupLocation = WindowStartupLocation.CenterScreen,
            Content = browser,
        };
        window.Loaded += async (_, _) => await LoadSiteAsync(window, browser, site);

        app.Run(window);
    }

    private static async Task LoadSiteAsync(Window window, WebView2 browser, string site)
    {
        try
        {
            var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "T3 Gather", "WebView2");
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
            if (!window.IsVisible)
            {
                return;
            }

            await browser.EnsureCoreWebView2Async(environment);
            if (!window.IsVisible)
            {
                return;
            }

            browser.CoreWebView2.SetVirtualHostNameToFolderMapping(SiteHost, site,
                CoreWebView2HostResourceAccessKind.DenyCors);
            browser.Source = new Uri($"https://{SiteHost}/index.html");
        }
        catch (Exception exception)
        {
            if (!window.IsVisible)
            {
                return;
            }

            MessageBox.Show(window, $"Could not open T3 Gather.\n\n{exception.Message}", AppTitle,
                MessageBoxButton.OK, MessageBoxImage.Error);
            window.Close();
        }
    }
}
