using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Principal;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Animation;
using Microsoft.Win32;
using Forms = System.Windows.Forms;

namespace Prime
{
    public partial class Setup : Window
    {
        private enum Page { Options, About, Confirm, Installing, Complete, Failed }
        private Page page;
        private readonly string package, appFile, registryKey, personalPath, machinePath;
        private readonly long bytes;
        private readonly bool elevated;
        private string destination;
        private int exitCode = 1;
        private bool All => Machine.IsChecked == true;
        private string Existing => All ? machinePath : personalPath;
        private string DefaultLocation => Existing ?? Path.Combine(
            All ? Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles) :
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs"),
            Path.GetFileNameWithoutExtension(appFile));

        [STAThread]
        public static int Main(string[] args)
        {
            if (args.Length != 6 || !File.Exists(args[0])) return 2;
            using (var mutex = new Mutex(true, @"Local\PrimeRP.Setup." + Path.GetFileNameWithoutExtension(args[4]), out bool first))
            {
                if (!first)
                {
                    MessageBox.Show("Мастер установки уже открыт.", "PRIME RP");
                    return 1;
                }
                try
                {
                    var app = new Application();
                    var setup = new Setup(args);
                    app.Run(setup);
                    return setup.exitCode;
                }
                catch (Exception ex)
                {
                    MessageBox.Show("Не удалось открыть мастер установки.\n" + ex.GetBaseException().Message, "PRIME RP");
                    return 2;
                }
            }
        }

        private Setup(string[] args)
        {
            package = args[0];
            bytes = checked(long.Parse(args[2], CultureInfo.InvariantCulture) * 1024);
            registryKey = args[3];
            appFile = Path.GetFileName(args[4]);
            elevated = new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);
            personalPath = Registered(false);
            machinePath = Registered(true);
            InitializeComponent();
            var work = SystemParameters.WorkArea;
            double scale = Math.Min(1, Math.Min((work.Width-16) / Width, (work.Height-16) / Height));
            Width *= scale;
            Height *= scale;
            VersionText.Text = "Версия " + args[1] + "   ·   x64";
            Machine.IsChecked = args[5] == "all" || (machinePath != null && personalPath == null && args[5] == "auto");
            Personal.IsChecked = !All;
            ShowPage(Page.Options);
        }

        private string Registered(bool machine)
        {
            using (RegistryKey key = (machine ? Registry.LocalMachine : Registry.CurrentUser).OpenSubKey(registryKey))
            {
                string value = key?.GetValue("InstallLocation") as string;
                return string.IsNullOrWhiteSpace(value) ? null : value.TrimEnd('\\');
            }
        }

        private void ScopeChanged(object sender, RoutedEventArgs e)
        {
            Folder.Text = DefaultLocation;
            Action.Content = Existing == null ? "Установить" : "Переустановить";
            Header.Text = Existing == null ? "Установка лаунчера" : "Переустановка лаунчера";
            if (Existing != null)
            {
                var desktop = All ? Environment.SpecialFolder.CommonDesktopDirectory : Environment.SpecialFolder.DesktopDirectory;
                Shortcut.IsChecked = File.Exists(Path.Combine(Environment.GetFolderPath(desktop), Path.GetFileNameWithoutExtension(appFile) + ".lnk"));
            }
            else Shortcut.IsChecked = true;
            CheckFolder();
        }

        private static bool Same(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);
        private static bool Inside(string path, string parent) => Same(path, parent) ||
            path.StartsWith(parent.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);

        private static string LocalDirectory(string input)
        {
            string path = input.Trim().TrimEnd('\\');
            if (path.Length < 4 || path.Length > 195 || path[1] != ':' || path[2] != '\\' ||
                !char.IsLetter(path[0]) || path.Substring(3).Split('\\').Any(seg =>
                    seg.Length == 0 || seg.TrimEnd(' ','.') != seg || seg.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
                    System.Text.RegularExpressions.Regex.IsMatch(seg, @"^(con|prn|aux|nul|com\d|lpt\d)(\.|$)", System.Text.RegularExpressions.RegexOptions.IgnoreCase)))
                return null;
            var full = Path.GetFullPath(path);
            if (!Same(full,path) || File.Exists(full)) return null;
            var drive = new DriveInfo(Path.GetPathRoot(full));
            if (drive.DriveType != DriveType.Fixed || !drive.IsReady) return null;
            for (var dir = new DirectoryInfo(full); dir != null; dir = dir.Parent)
                if (dir.Exists && (dir.Attributes & FileAttributes.ReparsePoint) != 0) return null;
            return full;
        }

        private static string Amount(long size)
        {
            return size >= (1L<<30) ? (size / (double)(1L<<30)).ToString("0.#", new CultureInfo("ru-RU")) + " ГБ"
                : Math.Ceiling(size / 1048576d) + " МБ";
        }

        private string ValidateLocation()
        {
            Space.Text = "Требуется " + Amount(bytes);
            string dir = LocalDirectory(Folder.Text);
            if (dir == null || Inside(dir, Environment.GetFolderPath(Environment.SpecialFolder.Windows)))
                return "Укажите отдельную папку на локальном диске.";
            var disk = new DriveInfo(Path.GetPathRoot(dir));
            Space.Text += "      ·      Свободно " + Amount(disk.AvailableFreeSpace);
            if (disk.AvailableFreeSpace < bytes) return "На выбранном диске недостаточно места.";
            long packed = new FileInfo(package).Length;
            // NSIS keeps the package and stages the unpacked files before copying.
            var temp = new DriveInfo(Path.GetPathRoot(Path.GetTempPath()));
            var cache = new DriveInfo(Path.GetPathRoot(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)));
            long tempSpace = bytes + packed + (Same(temp.Name, disk.Name) ? bytes : 0L)
                + (Same(cache.Name, temp.Name) ? packed : 0L);
            if (temp.AvailableFreeSpace < tempSpace || cache.AvailableFreeSpace < packed)
                return "Недостаточно места для временных файлов установки.";
            if (!All && !elevated && (Inside(dir, Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles)) ||
                 Inside(dir, Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86))))
                return "Для этой папки выберите установку для всех пользователей.";
            if (Directory.Exists(dir) && Directory.EnumerateFileSystemEntries(dir).Any() && !Same(dir, Existing))
                return "Папка не пуста. Выберите отдельную папку для лаунчера.";
            if (Existing != null && !Same(Existing,dir) && (Inside(dir,Existing) || Inside(Existing,dir)))
                return "Новая папка должна находиться вне предыдущей установки.";
            if (All && personalPath != null)
                return "Сначала удалите персональную установку через параметры Windows.";
            if (!All && machinePath != null && personalPath == null)
                return "Лаунчер уже установлен для всех пользователей.";
            destination = dir;
            return null;
        }

        private bool CheckFolder()
        {
            if (page != Page.Options && page != Page.Confirm) return false;
            string error;
            try { error = ValidateLocation(); }
            catch { error = "Не удалось проверить диск. Выберите другую папку."; }
            Hint.Text = error ?? (All && !elevated ? "Windows запросит разрешение администратора." : "");
            Hint.Foreground = error != null ? Brushes.LightSalmon : (Brush)FindResource("Subtle");
            Action.IsEnabled = error == null;
            return error == null;
        }

        private void PathChanged(object sender, RoutedEventArgs e)
        {
            string path = Folder.Text;
            var text = new FormattedText(path, CultureInfo.CurrentCulture, FlowDirection.LeftToRight,
                new Typeface(Folder.FontFamily,Folder.FontStyle,Folder.FontWeight,Folder.FontStretch),
                Folder.FontSize, Folder.Foreground, VisualTreeHelper.GetDpi(this).PixelsPerDip);
            int separator = path.LastIndexOf('\\');
            PreviewPath.Text = text.Width > 349 && separator > 3 ? path.Substring(0,3) + "…" + path.Substring(separator) : path;
            CheckFolder();
        }

        private void Pick(object sender, RoutedEventArgs e)
        {
            using (var picker = new Forms.FolderBrowserDialog { Description = "Выберите папку для лаунчера PRIME RP", ShowNewFolderButton = true })
            {
                var owner = new Forms.NativeWindow();
                owner.AssignHandle(new WindowInteropHelper(this).Handle);
                try
                {
                    if (Directory.Exists(Folder.Text)) picker.SelectedPath = Folder.Text;
                    if (picker.ShowDialog(owner) != Forms.DialogResult.OK) return;
                    string path = picker.SelectedPath;
                    var name = Path.GetFileNameWithoutExtension(appFile);
                    if (!Same(path,Existing) && !Same(Path.GetFileName(path), name) &&
                        (path.Length <= 3 || Directory.EnumerateFileSystemEntries(path).Any()))
                        path = Path.Combine(path,name);
                    Folder.Text = path;
                    Folder.CaretIndex = path.Length;
                }
                catch { Hint.Text = "Папка недоступна. Выберите другой путь."; }
                finally { owner.ReleaseHandle(); }
            }
        }

        private void ShowPage(Page next, string error = "")
        {
            page = next;
            bool busy = next == Page.Installing;
            Options.Visibility = next == Page.Options ? Visibility.Visible : Visibility.Collapsed;
            About.Visibility = next == Page.About ? Visibility.Visible : Visibility.Collapsed;
            Status.Visibility = next == Page.Options || next == Page.About ? Visibility.Collapsed : Visibility.Visible;
            Help.Visibility = next == Page.Options || next == Page.About ? Visibility.Visible : Visibility.Hidden;
            CancelReplacement.Visibility = next == Page.Confirm ? Visibility.Visible : Visibility.Collapsed;
            Action.IsDefault = next != Page.Confirm;
            Action.IsEnabled = Exit.IsEnabled = !busy;
            Action.Visibility = busy ? Visibility.Hidden : Visibility.Visible;
            Progress.Visibility = busy ? Visibility.Visible : Visibility.Collapsed;
            ShowDirectory.Visibility = next == Page.Complete ? Visibility.Visible : Visibility.Collapsed;
            Location.Text = destination;
            Slide.BeginAnimation(TranslateTransform.XProperty,null);
            switch (next)
            {
                case Page.Options:
                    Action.Content = Existing == null ? "Установить" : "Переустановить";
                    CheckFolder();
                    break;
                case Page.About:
                    Action.Content = "Назад";
                    break;
                case Page.Confirm:
                    Symbol.Data = Geometry.Parse("M35,24 A10,10 0 1 0 31,33 M35,15 V24 H26");
                    StatusTitle.Text = "Заменить лаунчер?";
                    Description.Text = "Мастер удалит предыдущую версию и установит PRIME RP в указанную папку. Настройки лаунчера сохранятся.";
                    Action.Content = "Переустановить";
                    CancelReplacement.Focus();
                    break;
                case Page.Installing:
                    Symbol.Data = Geometry.Parse("M25,13 V31 L18,24 M25,31 L32,24 M15,36 H35");
                    StatusTitle.Text = "Установка лаунчера";
                    Description.Text = "Распаковываем файлы PRIME RP…";
                    Slide.BeginAnimation(TranslateTransform.XProperty, new DoubleAnimation(-150,500,TimeSpan.FromSeconds(1.35)) { RepeatBehavior = RepeatBehavior.Forever });
                    break;
                case Page.Complete:
                    Symbol.Data = Geometry.Parse("M15,25 L22,32 36,18");
                    StatusTitle.Text = "Лаунчер установлен";
                    Description.Text = "Откройте PRIME RP, укажите игровой ник и выберите папку игры.";
                    Action.Content = "Запустить";
                    exitCode = 0;
                    break;
                case Page.Failed:
                    Symbol.Data = Geometry.Parse("M25,13 V28 M25,35 V36");
                    StatusTitle.Text = "Установка прервана";
                    Description.Text = error;
                    Action.Content = "Назад";
                    exitCode = 2;
                    break;
            }
        }

        private bool HasUnexpectedFiles(string path)
        {
            if (path == null || !Directory.Exists(path)) return false;
            if (LocalDirectory(path) == null || !File.Exists(Path.Combine(path,appFile)) ||
                !File.Exists(Path.Combine(path,"Uninstall " + appFile))) return true;
            var files = new[] {appFile,"Uninstall " + appFile,"chrome_100_percent.pak","chrome_200_percent.pak","d3dcompiler_47.dll",
                "dxcompiler.dll","dxil.dll","ffmpeg.dll","icudtl.dat","libEGL.dll","libGLESv2.dll","LICENSE.electron.txt",
                "LICENSES.chromium.html","resources.pak","snapshot_blob.bin","v8_context_snapshot.bin","vk_swiftshader_icd.json",
                "vk_swiftshader.dll","vulkan-1.dll","uninstallerIcon.ico"};
            foreach (var item in new DirectoryInfo(path).EnumerateFileSystemInfos())
            {
                if ((item.Attributes & FileAttributes.ReparsePoint) != 0) return true;
                var directory = item as DirectoryInfo;
                if (directory == null) { if (!files.Contains(item.Name, StringComparer.OrdinalIgnoreCase)) return true; continue; }
                bool locales = Same(item.Name,"locales");
                if (!locales && !Same(item.Name,"resources")) return true;
                foreach (var child in directory.EnumerateFileSystemInfos())
                    if ((child.Attributes & (FileAttributes.Directory|FileAttributes.ReparsePoint)) != 0 ||
                        (locales ? !Same(child.Extension,".pak") : !new[]{"app.asar","app-update.yml","elevate.exe",
                            "7z.exe","7z.dll","License.txt","omp-launcher.exe","omp-launcher.log","openmp-NOTICE.txt","openmp-LICENSE.txt"}.Contains(child.Name)))
                        return true;
            }
            return false;
        }

        private async void Submit(object sender, RoutedEventArgs args)
        {
            if (page == Page.Complete)
            {
                try { Process.Start(new ProcessStartInfo(Path.Combine(destination,appFile)) { WorkingDirectory=destination, UseShellExecute=true }); Close(); }
                catch { Description.Text = "Не удалось запустить лаунчер. Откройте его из папки установки."; }
                return;
            }
            if (page != Page.Options && page != Page.Confirm) { if (page != Page.Installing) ShowPage(Page.Options); return; }
            if (!CheckFolder()) { ShowPage(Page.Options); return; }
            try
            {
                if (Process.GetProcessesByName(Path.GetFileNameWithoutExtension(appFile)).Length != 0)
                {
                    ShowPage(Page.Options);
                    Hint.Text = "Сначала закройте лаунчер, в том числе в трее.";
                    return;
                }
                if (HasUnexpectedFiles(Existing))
                {
                    ShowPage(Page.Options);
                    Hint.Text = "Проверьте старую установку и перенесите посторонние файлы.";
                    return;
                }
                if (Existing != null && page != Page.Confirm) { ShowPage(Page.Confirm); return; }
                if (!All || elevated)
                {
                    Directory.CreateDirectory(destination);
                    using (new FileStream(Path.Combine(destination,Guid.NewGuid().ToString("N")+".tmp"),FileMode.CreateNew,
                        FileAccess.Write,FileShare.None,1,FileOptions.DeleteOnClose)) {}
                }
                string options = "/S /PRIMEWIZARD " + (All ? "/allusers" : "/currentuser") +
                    (Shortcut.IsChecked == true ? "" : " --no-desktop-shortcut") + " /PRIMEPATH=\"" + destination + "\"";
                var start = new ProcessStartInfo(package,options) { UseShellExecute=true, WorkingDirectory=Path.GetDirectoryName(package) };
                if (All && !elevated) start.Verb = "runas";
                ShowPage(Page.Installing);
                int result = await Task.Run(()=>{
                    using (var worker = Process.Start(start))
                    {
                        worker.WaitForExit();
                        return worker.ExitCode;
                    }
                });
                if (result != 0 || !Same(Registered(All),destination) ||
                    !File.Exists(Path.Combine(destination,appFile)) ||
                    !File.Exists(Path.Combine(destination,"resources","app.asar")) ||
                    !File.Exists(Path.Combine(destination,"resources","7z.exe")) ||
                    !File.Exists(Path.Combine(destination,"resources","7z.dll")) ||
                    !File.Exists(Path.Combine(destination,"resources","omp-launcher.exe")) ||
                    !File.Exists(Path.Combine(destination,"Uninstall " + appFile)))
                    ShowPage(Page.Failed,"Windows не подтвердила установку. Проверьте права на папку и свободное место. Код завершения — "+result+".");
                else ShowPage(Page.Complete);
            }
            catch (Win32Exception ex) when (ex.NativeErrorCode == 1223) { ShowPage(Page.Failed,"Вы отменили запрос Windows. Можно выбрать установку только для себя."); }
            catch (UnauthorizedAccessException) { ShowPage(Page.Failed,"Нет прав на запись. Выберите другую папку или установку для всех пользователей."); }
            catch (Exception) { ShowPage(Page.Failed,"Не удалось установить файлы. Проверьте папку, права доступа и свободное место."); }
        }

        private void Back(object sender, RoutedEventArgs e) => ShowPage(Page.Options);
        private void ToggleHelp(object sender, RoutedEventArgs e) => ShowPage(page == Page.About ? Page.Options : Page.About);
        private void OpenPath(object sender, RoutedEventArgs e)
        {
            try { Process.Start(new ProcessStartInfo(destination){UseShellExecute=true}); }
            catch { Description.Text = "Каталог установки недоступен."; }
        }
        private void Drag(object sender, MouseButtonEventArgs e) { if (e.LeftButton == MouseButtonState.Pressed) DragMove(); }
        private void Minimize(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;
        private void Quit(object sender, RoutedEventArgs e) => Close();
        private void ClosingWindow(object sender, CancelEventArgs e) { e.Cancel = page == Page.Installing; }
        private void KeyPressed(object sender, KeyEventArgs e)
        {
            if (e.Key != Key.Escape) return;
            if (page == Page.Confirm || page == Page.About || page == Page.Failed) ShowPage(Page.Options);
            else if (page != Page.Installing) Close();
        }
    }
}
