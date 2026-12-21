$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Drawing,System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Desktop {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr w,IntPtr dc,uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(Point p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr w,int flag);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
  [DllImport("user32.dll")] public static extern void mouse_event(int flags,int x,int y,int data,UIntPtr extra);
  [StructLayout(LayoutKind.Sequential)] public struct Point {public int x,y;}
  [StructLayout(LayoutKind.Explicit,Size=40)] struct Input {
    [FieldOffset(0)] public uint type;
    [FieldOffset(10)] public ushort scan;
    [FieldOffset(12)] public uint flags;
  }
  [DllImport("user32.dll")] static extern uint SendInput(uint count,Input[] inputs,int size);
  public static void Type(IntPtr w,string text) {
    foreach(char c in text) {
      if(GetForegroundWindow()!=w) throw new Exception("Focus changed");
      var down=new Input{type=1,scan=c,flags=4};
      var up=down; up.flags=6;
      if(SendInput(2,new[]{down,up},Marshal.SizeOf(typeof(Input)))!=2) throw new Exception("Input blocked");
    }
  }
  public static void Move(IntPtr w,int x,int y,bool activate=false) {
    if((!activate && GetForegroundWindow()!=w) || GetAncestor(WindowFromPoint(new Point{x=x,y=y}),2)!=w || !SetCursorPos(x,y))
      throw new Exception("Window moved or covered");
  }
  public static void Mouse(int flags,int data) { mouse_event(flags,0,0,data,UIntPtr.Zero); }
}
"@
[void][Desktop]::SetProcessDPIAware()
$root = [Windows.Automation.AutomationElement]::RootElement
$any = [Windows.Automation.Condition]::TrueCondition
$last = ''
$target = $null
function Invoke-DesktopAction($a) {
  if ($a.action -eq 'list') {
    $windows = $root.FindAll([Windows.Automation.TreeScope]::Children,$any)
    return @{windows=@(foreach ($item in $windows) {
      $c=$item.Current
      if ($c.Name -and $c.NativeWindowHandle -and !$c.IsOffscreen) {
        @{id=$c.NativeWindowHandle;title=$c.Name}
      }
    })}
  }
  $h = [IntPtr][int]$a.window
  if ($a.action -eq 'inspect') {
    $script:last = ''
    $script:target = $null
    if ($h -eq [IntPtr]::Zero -or [Desktop]::GetAncestor($h,2) -ne $h) {throw 'Window unavailable'}
    $window = [Windows.Automation.AutomationElement]::FromHandle($h)
    if (!$window -or $window.Current.IsOffscreen) {throw 'Window unavailable'}
    if ([Desktop]::GetForegroundWindow() -ne $h) {
      [void][Desktop]::SetForegroundWindow($h)
      Start-Sleep -Milliseconds 200
    }
  } else {
    $window = $script:target
    if (!$window -or $window.Current.NativeWindowHandle -ne $a.window) {throw 'Inspect this window first'}
    if ($a.action -eq 'snapshot') {Start-Sleep -Milliseconds 60}
  }
  $activate = $a.action -eq 'click' -and !$a.requireFocus
  if ($a.action -ne 'inspect' -and !$activate -and [Desktop]::GetForegroundWindow() -ne $h) {throw "Focus changed. Inspect and click the window first."}
  $current = $window.Current
  if ($current.IsOffscreen) {throw 'Window unavailable'}
  $bounds = $current.BoundingRectangle
  $r = [Drawing.Rectangle]::new($bounds.X,$bounds.Y,$bounds.Width,$bounds.Height)
  $stamp = "$h $r"
  if ($a.action -ne 'inspect' -and $last -ne $stamp) {throw 'Inspect this window first'}
  if ($a.action -in 'inspect','snapshot') {
    if ($r.Width -lt 1 -or $r.Height -lt 1 -or $r.Width*$r.Height -gt 20000000) {throw 'Invalid window size'}
    $bmp = [Drawing.Bitmap]::new($r.Width,$r.Height)
    $g = [Drawing.Graphics]::FromImage($bmp)
    $stream = [IO.MemoryStream]::new()
    try {
      $dc=$g.GetHdc()
      try { if (![Desktop]::PrintWindow($h,$dc,2)) {throw 'Cannot capture window'} }
      finally { $g.ReleaseHdc($dc) }
      $bmp.Save($stream,[Drawing.Imaging.ImageFormat]::Jpeg)
      $image = [Convert]::ToBase64String($stream.ToArray())
    } finally { $g.Dispose(); $bmp.Dispose(); $stream.Dispose() }
    if ($a.action -eq 'snapshot') {
      return @{ok=$true;image=$image;width=$r.Width;height=$r.Height}
    }
    $walker = [Windows.Automation.TreeWalker]::ControlViewWalker
    $queue = [Collections.Queue]::new()
    $queue.Enqueue($window)
    $controls = @(for ($n=0; $queue.Count -and $n -lt 150; $n++) {
      $item=$queue.Dequeue()
      try {
        $c=$item.Current
        $b=$c.BoundingRectangle
        if (!$c.IsOffscreen -and !$c.IsPassword -and $c.Name -and !$b.IsEmpty) {
          @{name=$c.Name.Substring(0,[Math]::Min(100,$c.Name.Length));role=$c.LocalizedControlType;
            x=[int]($b.X+$b.Width/2-$r.X);y=[int]($b.Y+$b.Height/2-$r.Y)}
        }
        $child=$walker.GetFirstChild($item)
        while ($child -and $queue.Count -lt 150) {
          $queue.Enqueue($child)
          $child=$walker.GetNextSibling($child)
        }
      } catch {}
    })
    $script:last=$stamp
    $script:target=$window
    return @{image=$image;controls=$controls;width=$r.Width;height=$r.Height}
  }
  if ($a.action -eq 'type') {
    if ($a.text -isnot [string] -or $a.text.Length -gt 2000) {throw 'Invalid text'}
    [Desktop]::Type($h,$a.text)
  } elseif ($a.action -eq 'key') {
    if ($a.key -notin 'Enter','Tab','Backspace','Left','Right','Up','Down','Delete','Space') {throw 'Invalid key'}
    $key=if ($a.key -eq 'Space') {' '} else {'{'+$a.key+'}'}
    [Windows.Forms.SendKeys]::SendWait($key)
  } else {
    function Test-Point($x,$y) {
      if ($null -eq $x -or $null -eq $y -or $x -lt 0 -or $y -lt 0 -or $x -ge $r.Width -or $y -ge $r.Height) {throw 'Outside window'}
    }
    Test-Point $a.x $a.y
    [Desktop]::Move($h,($r.X+$a.x),($r.Y+$a.y),$activate)
    switch ($a.action) {
      click { [Desktop]::Mouse(6,0) }
      double { [Desktop]::Mouse(6,0); [Desktop]::Move($h,($r.X+$a.x),($r.Y+$a.y),$false); [Desktop]::Mouse(6,0) }
      scroll { [Desktop]::Mouse(2048,120*[Math]::Min(10,[Math]::Max(-10,[int]$a.ticks))) }
      drag {
        Test-Point $a.toX $a.toY
        [Desktop]::Mouse(2,0)
        try {
          for ($i=1;$i -le 12;$i++) {
            [Desktop]::Move($h,($r.X+$a.x+($a.toX-$a.x)*$i/12),($r.Y+$a.y+($a.toY-$a.y)*$i/12),$false)
            Start-Sleep -Milliseconds 10
          }
        } finally { [Desktop]::Mouse(4,0) }
      }
      default {throw 'Unknown action'}
    }
  }
  return @{ok=$true}
}
while ($null -ne ($line=[Console]::ReadLine())) {
  try { $result=Invoke-DesktopAction (ConvertFrom-Json -InputObject $line) }
  catch { $result=@{error=$_.Exception.Message} }
  [Console]::WriteLine((ConvertTo-Json -InputObject $result -Depth 5 -Compress))
}
