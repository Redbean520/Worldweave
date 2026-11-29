param([Parameter(Mandatory=$true)][string]$FilePath,[Parameter(Mandatory=$true)][int]$ProcessId)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class DialogClick {
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
 [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string text);
 [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr dialog, int id);
 [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr window);
}
'@
$probePid=$ProcessId
$nativePath=$FilePath.Replace('/','\')
$root=[System.Windows.Automation.AutomationElement]::RootElement
$processCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty,$probePid)
$deadline=[DateTime]::UtcNow.AddSeconds(15)
do {
 $windows=$root.FindAll([System.Windows.Automation.TreeScope]::Children,$processCondition)
 foreach($window in $windows){
  $dialogCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty,'#32770')
  $dialog=$window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$dialogCondition)
  if($window.Current.ClassName -eq '#32770'){$dialog=$window}
  if($null -eq $dialog){continue}
  $window=$dialog
  $idCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty,'1148')
  $combo=$window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$idCondition)
  if($null -eq $combo){
   $saveCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty,'FileNameControlHost')
   $combo=$window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$saveCondition)
  }
  if($null -ne $combo){
   $editCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty,'Edit')
   $edits=@($combo.FindAll([System.Windows.Automation.TreeScope]::Descendants,$editCondition))
   if($combo.Current.ClassName -eq 'Edit'){$edits+= $combo}
   $filled=$false
   foreach($edit in $edits){
    if(!$edit.Current.IsEnabled){continue}
    $pattern=$null
    if($edit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pattern) -and !$pattern.Current.IsReadOnly){
     $pattern.SetValue($nativePath)
     $filled=$pattern.Current.Value -eq $nativePath
    } elseif($edit.Current.NativeWindowHandle){
     $filled=[DialogClick]::SendMessage([IntPtr]$edit.Current.NativeWindowHandle,12,[IntPtr]::Zero,$nativePath) -ne [IntPtr]::Zero
    }
    if($filled){break}
   }
   if(!$filled){continue}
   $buttonCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty,'1')
   $typeCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty,'Button')
   $both=New-Object System.Windows.Automation.AndCondition($buttonCondition,$typeCondition)
   $button=$window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$both)
   $buttonHandle=[DialogClick]::GetDlgItem([IntPtr]$window.Current.NativeWindowHandle,1)
   if(!$buttonHandle -and $null -ne $button){$buttonHandle=[IntPtr]$button.Current.NativeWindowHandle}
   if(!$buttonHandle -or ![DialogClick]::IsWindowEnabled($buttonHandle)){continue}
   if(![DialogClick]::PostMessage($buttonHandle,245,[IntPtr]::Zero,[IntPtr]::Zero)){continue}
   Write-Output 'Native file dialog submitted'
   exit 0
  }
 }
 Start-Sleep -Milliseconds 200
}while([DateTime]::UtcNow -lt $deadline)
throw 'Native file dialog was not found for the test process'
