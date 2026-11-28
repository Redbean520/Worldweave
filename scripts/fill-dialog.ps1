param([Parameter(Mandatory=$true)][string]$FilePath,[int]$ProcessId)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type 'using System;using System.Runtime.InteropServices;public class DialogClick{[DllImport("user32.dll")]public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);}'
$probePid=if ($ProcessId) { $ProcessId } else { [int](Get-Content "$PSScriptRoot/../evidence/native-pid.txt") }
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
   $editCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Edit)
   $edit=$combo.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$editCondition)
   if($null -eq $edit){$edit=$combo}
   $value=$edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
   $value.SetValue($FilePath.Replace('/','\'))
   $buttonCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty,'1')
   $typeCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
   $both=New-Object System.Windows.Automation.AndCondition($buttonCondition,$typeCondition)
   $button=$window.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$both)
   [DialogClick]::PostMessage([IntPtr]$button.Current.NativeWindowHandle,245,[IntPtr]::Zero,[IntPtr]::Zero)|Out-Null
   Write-Output 'Native file dialog submitted'
   exit 0
  }
 }
 Start-Sleep -Milliseconds 200
}while([DateTime]::UtcNow -lt $deadline)
throw 'Native file dialog was not found for the test process'
