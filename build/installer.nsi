Unicode true
SetCompressor zlib

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "nsDialogs.nsh"
!include "WinMessages.nsh"

!define APP_NAME "萤光笔记"
!define APP_ID "Glimnote"
; 版本号只有一个来源：package.json。打包脚本 scripts/build-installer.mjs 读取后
; 通过 makensis -DAPP_VERSION=x.y.z 传进来，这里不写默认值，免得两处版本各写各的。
!ifndef APP_VERSION
  !error "APP_VERSION 未定义：请用 npm run package:win 或 npm run installer 打包（版本号取自 package.json）。"
!endif
; VIProductVersion 只接受四段纯数字，预发版（0.1.19-beta.1）要单独传去掉后缀的数字版本：
;   makensis -DAPP_VERSION=0.1.19-beta.1 -DAPP_VERSION_NUM=0.1.19 ...
!ifndef APP_VERSION_NUM
  !define APP_VERSION_NUM "${APP_VERSION}"
!endif
!define APP_EXE "Glimnote.exe"
; 待打包的解包目录，默认 electron-builder 的产物，可用 makensis -DSRC_DIR=... 覆盖
!ifndef SRC_DIR
  !define SRC_DIR "../release/win-unpacked"
!endif

; 完成页：是否开机启动 / 立即运行
Var FinishAutostart
Var FinishRun

; 当前是否停在「应用正在运行」提示页（决定「取消」按哪种方式退出）
Var RunningActive

; 安装目录写入测试结果：1 = 能写，0 = 不能写
Var InstallDirWritable

; 原来指向的旧安装目录（写不进去、被改用当前用户目录时记下来）：
; 安装成功后顺手清理，删不掉再提示用户手动删。
Var StaleInstallDir

; 卸载器是否已经是「以管理员身份重新运行」的第二次尝试（1 = 是），防止反复提权
Var UninstallRetried

Name "${APP_NAME}"
; 安装包输出路径，可用 makensis -DOUTFILE=... 覆盖（例如先写到临时目录再拷贝）
!ifndef OUTFILE
  !define OUTFILE "../release/Glimnote-Setup-${APP_VERSION}.exe"
!endif
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP_ID}"
InstallDirRegKey HKCU "Software\${APP_ID}" "InstallDir"
RequestExecutionLevel user
BrandingText "${APP_NAME} ${APP_VERSION}"
ShowInstDetails show
ShowUninstDetails show

VIProductVersion "${APP_VERSION_NUM}.0"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "FileDescription" "${APP_NAME} 安装程序"
VIAddVersionKey "LegalCopyright" "Copyright (C) 2026 ${APP_NAME}"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
; 不用 MUI 自带的通用退出确认，换成下面 RunningAbort：
; 「正在运行」页的取消 = 手动关闭，其它页保留一次退出确认
!define MUI_CUSTOMFUNCTION_ABORT RunningAbort

; 首屏先讲产品是什么，再保留安全软件提示（360 / 电脑管家拦截是更新失败的主要原因）
!define MUI_WELCOMEPAGE_TITLE "欢迎使用萤光笔记"
!define MUI_WELCOMEPAGE_TEXT "本地优先的 Markdown 笔记：所有内容都保存在你自己的电脑里，无需服务器，随时可以直接打开、备份和带走。$\r$\n$\r$\n需要多设备时再连接 GitCode / Gitee / GitHub 同步，冲突会保留副本，不会静默覆盖。$\r$\n$\r$\n如果 360 安全卫士 / 电脑管家提示「修改文件」或「有程序正在修改系统」，请选择「允许」，否则安装或更新会中断。安装期间建议暂时退出这类安全软件。"

!insertmacro MUI_PAGE_WELCOME
; 安装前如果程序还开着，先插一页让用户选择怎么关掉（没开着会自动跳过）
Page custom RunningPageCreate RunningPageLeave
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
Page custom FinishPageCreate FinishPageLeave

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"

; 覆盖安装前先处理正在运行的旧版本，否则 Glimnote.exe 被占用会导致文件复制失败。
; 静默升级（electron-updater）没人可以问，直接结束进程；
; 交互安装交给下面的「萤光笔记正在运行」页，让用户选自动关闭还是自己关。
;
; 这里还先探一次安装目录能不能写：$INSTDIR 此时已经由 InstallDir 与
; InstallDirRegKey（HKCU\Software\Glimnote\InstallDir）填好。卸载不完整的机器上，
; 注册表常常还指着上次装到的受保护目录（例如 E:\Program Files\Glimnote，由管理员
; 权限创建，普通账户写不进去），或者盘符已经不存在——解包后再重试 robocopy 也没用。
; 遇到这种情况直接改用当前用户目录，别把用户留在一条写不进去的路径上。
Function .onInit
  ${If} ${Silent}
    nsExec::Exec 'cmd /c taskkill /IM ${APP_EXE} /F >NUL 2>NUL'
    Pop $0
    Sleep 1200

    ; 静默升级（electron-updater）不能弹窗：写不进去就自动退回当前用户目录
    Call TestInstallDirWritable
    ${If} $InstallDirWritable != 1
      StrCpy $StaleInstallDir "$INSTDIR"
      StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP_ID}"
      Call TestInstallDirWritable
      ${If} $InstallDirWritable != 1
        Abort
      ${EndIf}
    ${EndIf}
  ${Else}
    Call TestInstallDirWritable
    ${If} $InstallDirWritable != 1
      StrCpy $StaleInstallDir "$INSTDIR"
      StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP_ID}"
      MessageBox MB_OK|MB_ICONINFORMATION "原来的安装目录无法写入：$\r$\n$StaleInstallDir$\r$\n$\r$\n可能是上次卸载没有清理干净（目录只剩管理权限才能写），或者那个磁盘已不存在 / 已满。$\r$\n$\r$\n本次将安装到当前用户目录（不需要管理员权限）：$\r$\n$INSTDIR$\r$\n$\r$\n安装完成后会尽量清理旧目录；删不掉的话可以稍后手动删除。"
    ${EndIf}
  ${EndIf}
FunctionEnd

; —— 「萤光笔记正在运行」提示页 ——
; 没检测到进程就不显示这一页，直接进入安装。
Function RunningPageCreate
  ClearErrors
  nsExec::ExecToStack 'cmd /c tasklist /NH | find /I "${APP_EXE}" >NUL'
  Pop $0
  Pop $1
  ${If} $0 != 0
    Abort
  ${EndIf}

  StrCpy $RunningActive 1
  !insertmacro MUI_HEADER_TEXT "萤光笔记正在运行" "点「自动关闭」继续安装"

  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 56u "安装程序需要替换萤光笔记的程序文件，所以要先把它关掉。$\r$\n$\r$\n推荐点右下角「自动关闭」，会自动结束后台进程并继续安装；如果笔记里还有没保存的内容，建议先点「手动关闭」，自己退出后再重新安装。"

  ; 按钮直接复用向导底部的「下一步 / 取消」：位置、大小、对齐都和其他页面一致
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:自动关闭"
  GetDlgItem $0 $HWNDPARENT 3
  SendMessage $0 ${WM_SETTEXT} 0 "STR:手动关闭"
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 0

  nsDialogs::Show
FunctionEnd

; 离开这一页时先恢复按钮文字与「上一步」，再负责把程序关掉。
; 不恢复的话，下一屏「选择安装位置」会顶着「自动关闭」的字样。
Function RunningPageLeave
  StrCpy $RunningActive 0

  GetDlgItem $0 $HWNDPARENT 1
  EnableWindow $0 0

  nsExec::ExecToLog 'cmd /c taskkill /IM ${APP_EXE} /F >NUL 2>NUL'
  Pop $0
  Sleep 1500

  ClearErrors
  nsExec::ExecToStack 'cmd /c tasklist /NH | find /I "${APP_EXE}" >NUL'
  Pop $0
  Pop $1
  ${If} $0 == 0
    ; 可能还在退出托盘，再等一会儿
    Sleep 2000
    ClearErrors
    nsExec::ExecToStack 'cmd /c tasklist /NH | find /I "${APP_EXE}" >NUL'
    Pop $0
    Pop $1
  ${EndIf}

  ${If} $0 == 0
    StrCpy $RunningActive 1
    GetDlgItem $0 $HWNDPARENT 1
    EnableWindow $0 1
    MessageBox MB_OK|MB_ICONEXCLAMATION "没能自动关闭萤光笔记。$\r$\n$\r$\n请在托盘图标上右键退出，或打开窗口关闭它，再点「自动关闭」。"
    Abort
  ${EndIf}

  ; 成功后再恢复向导按钮，后面的页面照常显示「下一步 / 取消」
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:下一步(&N) >"
  GetDlgItem $0 $HWNDPARENT 3
  SendMessage $0 ${WM_SETTEXT} 0 "STR:取消(&C)"
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 1
FunctionEnd

; 退出确认：「正在运行」页直接说明怎么关，其它页面保留一次确认。
; 这里不要调用 Quit：NSIS 的 Quit 在 .onUserAbort 里会被当成 Abort（NSIS bug #1155），
; 安装程序会停在原页面不退出。直接返回，MUI 的取消流程会自己退出；想留在安装程序里才调用 Abort。
Function RunningAbort
  ${If} $RunningActive == 1
    MessageBox MB_OK|MB_ICONINFORMATION "请先关闭萤光笔记：窗口右上角的关闭按钮，或右键托盘图标选「退出」。$\r$\n$\r$\n确认已经完全退出后，重新双击安装程序即可。本次安装到此结束。"
  ${Else}
    MessageBox MB_YESNO|MB_ICONQUESTION "确定要退出安装吗？$\r$\n$\r$\n尚未安装完成，已复制的文件会保留在安装目录里。" IDYES +2
    Abort
  ${EndIf}
FunctionEnd

; 完成页：默认勾选开机启动 + 立即运行，两项都还能取消
Function FinishPageCreate
  !insertmacro MUI_HEADER_TEXT "安装完成" "萤光笔记已经装好了。"

  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 38u "安装已完成，笔记保存在你自己的电脑上。$\r$\n$\r$\n下面两项可以按需要勾选，之后也能在设置里修改。"
  Pop $0

  ${NSD_CreateCheckbox} 0 46u 100% 12u "开机时自动启动萤光笔记"
  Pop $FinishAutostart
  ${NSD_Check} $FinishAutostart

  ${NSD_CreateCheckbox} 0 66u 100% 12u "立即运行萤光笔记"
  Pop $FinishRun
  ${NSD_Check} $FinishRun

  ; 最后一页：把「关闭」改成「完成」，并隐藏取消按钮
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:完成"
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 0

  nsDialogs::Show
FunctionEnd

Function FinishPageLeave
  ${NSD_GetState} $FinishAutostart $0
  ${If} $0 == 1
    ClearErrors
    ; 让应用自己写系统启动项：值名由 Electron 决定，安装器不手写注册表
    ExecWait '"$INSTDIR\${APP_EXE}" --install-autostart'
  ${Else}
    ; 升级安装时取消勾选也要真的关掉，否则旧版本留下的启动项还在
    ClearErrors
    ExecWait '"$INSTDIR\${APP_EXE}" --remove-autostart'
  ${EndIf}

  ${NSD_GetState} $FinishRun $0
  ${If} $0 == 1
    ; 刚覆盖完文件时句柄和杀毒扫描可能还没让开，稍等一下再启动，避免首次加载 -2
    Sleep 1200
    Exec '"$INSTDIR\${APP_EXE}"'
  ${EndIf}
FunctionEnd

; 复制程序文件前再确认一次旧版本已经退出：用户可能在「选择安装位置」页停留时，
; 后台又自启或手动打开了一个实例（「正在运行」页只在进入时检查过一次）。
; 关不掉就明说并让用户重试，不带着占用硬拷，避免把安装目录弄成半新半旧。
Function EnsureAppClosed
  StrCpy $R3 0
  close_loop:
    ClearErrors
    nsExec::ExecToStack 'cmd /c tasklist /NH | find /I "${APP_EXE}" >NUL'
    Pop $0
    Pop $1
    ${If} $0 != 0
      Return
    ${EndIf}
    nsExec::ExecToLog 'cmd /c taskkill /IM ${APP_EXE} /F >NUL 2>NUL'
    Pop $0
    Sleep 1000
    ClearErrors
    nsExec::ExecToStack 'cmd /c tasklist /NH | find /I "${APP_EXE}" >NUL'
    Pop $0
    Pop $1
    ${If} $0 != 0
      Return
    ${EndIf}
    IntOp $R3 $R3 + 1
    ${If} $R3 < 3
      Goto close_loop
    ${EndIf}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "萤光笔记还在运行，安装程序没能把它关掉，所以暂时不能替换程序文件。$\r$\n$\r$\n请右键任务栏右下角的萤光笔记托盘图标，选「退出」；也可以在任务管理器（Ctrl+Shift+Esc）里结束 Glimnote.exe，然后点「重试」。$\r$\n$\r$\n如果萤光笔记是以管理员身份运行的，安装程序也需要用管理员身份运行。" IDRETRY close_manual
  Abort
  close_manual:
    Goto close_loop
FunctionEnd

; 往安装日志里追加一行：调用前把内容放进 $R7。
; 和 robocopy 自己的输出写在同一个文件（$TEMP\glimnote-install.log），方便排查。
Function LogInstallLine
  FileOpen $9 "$TEMP\glimnote-install.log" a
  FileWrite $9 "$R7$\r$\n"
  FileClose $9
FunctionEnd

; 在安装目录里写一个探针文件再删掉，确认当前账户对 $INSTDIR 真的有写入权限。
; 装在 Program Files 这类受保护目录却没有以管理员身份运行时，创建或写入都会失败；
; 盘符不存在、磁盘只读或空间不足时同样失败。结果放在 $InstallDirWritable（1 能写 / 0 不能写）。
Function TestInstallDirWritable
  StrCpy $InstallDirWritable 0
  ClearErrors
  CreateDirectory "$INSTDIR"
  IfErrors done
  ClearErrors
  FileOpen $0 "$INSTDIR\.glimnote-write-test" w
  IfErrors done
  FileWrite $0 "ok"
  FileClose $0
  Delete "$INSTDIR\.glimnote-write-test"
  StrCpy $InstallDirWritable 1
  done:
FunctionEnd

; 把程序文件从临时解包目录带重试地复制进安装目录。
; 直接 File 覆盖时，只要有一个 DLL 正被安全软件扫描或还被旧进程占着，
; NSIS 就会弹出「不能打开要写入的文件」并中止，留下半新半旧的安装目录。
; robocopy 会按 /R 自动重试被占用的文件，仍然失败时再结束一次残留进程重来；
; 还是不行才弹中文说明，让用户选择重试或取消。
Function CopyAppFiles
  StrCpy $R2 0
  copy_try:
    IntOp $R2 $R2 + 1
    ClearErrors
    nsExec::ExecToStack '"$SYSDIR\robocopy.exe" "$PLUGINSDIR\app" "$INSTDIR" /E /R:1 /W:1 /NP /NJH /NJS /NDL /LOG+:"$TEMP\glimnote-install.log"'
    Pop $0
    Pop $1
    ${If} $0 < 8
      ; 退出码 0-7 都算成功，但仍要确认关键文件真的到位：
      ; 万一 robocopy 没能启动（退出码不是数字），不能当成成功继续往下走。
      ${If} ${FileExists} "$INSTDIR\${APP_EXE}"
      ${AndIf} ${FileExists} "$INSTDIR\d3dcompiler_47.dll"
      ${AndIf} ${FileExists} "$INSTDIR\resources\app.asar"
        StrCpy $R7 "robocopy 成功（退出码 $0）"
        Call LogInstallLine
        Return
      ${EndIf}
      StrCpy $R7 "robocopy 退出码 $0，但 Glimnote.exe / d3dcompiler_47.dll / resources\app.asar 没有全部到位"
      Call LogInstallLine
    ${Else}
      StrCpy $R7 "robocopy 失败（退出码 $0，第 $R2 次尝试）"
      Call LogInstallLine
    ${EndIf}
    ; 失败：可能占用的进程又起来了，再结束一次，稍等后重试
    nsExec::Exec 'cmd /c taskkill /IM ${APP_EXE} /F >NUL 2>NUL'
    Pop $0
    Sleep 800
    ${If} $R2 < 3
      Goto copy_try
    ${EndIf}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "还有文件没能写入安装目录：$\r$\n$INSTDIR$\r$\n$\r$\n常见原因有三个：$\r$\n1. 萤光笔记或它的后台进程还开着——请右键任务栏右下角的托盘图标选「退出」；$\r$\n2. 360 / 电脑管家 / 火绒等安全软件正在扫描或拦截——请在弹出的提示里选「允许」，或暂时退出安全软件；$\r$\n3. 目标磁盘空间不足，或当前账户对安装目录没有写入权限（例如装在 Program Files 下，却没有以管理员身份运行安装程序）。$\r$\n$\r$\n详细日志：$TEMP\glimnote-install.log$\r$\n$\r$\n点「重试」再试一次；点「取消」退出安装（已复制的文件会留在安装目录）。" IDRETRY copy_again
  Abort
  copy_again:
    StrCpy $R2 0
    Goto copy_try
FunctionEnd

Section "Install"
  SetShellVarContext current

  Call EnsureAppClosed

  Delete "$TEMP\glimnote-install.log"
  StrCpy $R7 "== 萤光笔记安装 ${APP_VERSION} =="
  Call LogInstallLine
  StrCpy $R7 "安装目录: $INSTDIR"
  Call LogInstallLine
  StrCpy $R7 "临时目录: $TEMP"
  Call LogInstallLine

  ; 先确认安装目录能不能写：装在 Program Files 等受保护目录（当前账户没有权限）、
  ; 盘符不存在或磁盘只读时，解包后再重试 robocopy 也没用，提前给用户明确的出路。
  Call TestInstallDirWritable
  ${If} $InstallDirWritable != 1
    StrCpy $R7 "写入测试未通过: $INSTDIR"
    Call LogInstallLine
    ${If} ${Silent}
      ; 静默安装（electron-updater 自动更新）没人能点弹窗：直接退回当前用户目录
      ${If} $StaleInstallDir == ""
        StrCpy $StaleInstallDir "$INSTDIR"
      ${EndIf}
      StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP_ID}"
      Call TestInstallDirWritable
      ${If} $InstallDirWritable != 1
        StrCpy $R7 "静默安装：用户目录同样无法写入: $INSTDIR"
        Call LogInstallLine
        SetErrorLevel 2
        Abort
      ${EndIf}
      StrCpy $R7 "静默安装：改用用户目录: $INSTDIR"
      Call LogInstallLine
    ${Else}
      MessageBox MB_YESNOCANCEL|MB_ICONEXCLAMATION "无法写入安装目录：$\r$\n$INSTDIR$\r$\n$\r$\n当前账户对这个目录没有写入权限（例如装在 Program Files 下，却没有以管理员身份运行安装程序；或者上次卸载不完整，旧目录只剩管理员能写），也可能该磁盘空间不足 / 不可写 / 盘符不存在。$\r$\n$\r$\n「是」：以管理员身份重新运行安装程序（推荐，沿用这个目录）$\r$\n「否」：改装到当前用户目录 $LOCALAPPDATA\Programs\${APP_ID}$（不需要管理员权限）$\r$\n「取消」：退出安装" IDYES elevate_install IDNO use_user_dir
      Abort
    elevate_install:
      ClearErrors
      ExecShell "runas" "$EXEPATH" "/D=$INSTDIR" SW_SHOWNORMAL
      ${If} ${Errors}
        MessageBox MB_OK|MB_ICONSTOP "没能以管理员身份重新运行安装程序（可能取消了 UAC 提示）。$\r$\n$\r$\n请点「取消」退出安装，然后右键安装包选「以管理员身份运行」，或在「选择安装位置」页改到当前用户目录。"
        Abort
      ${EndIf}
      StrCpy $R7 "已请求以管理员身份重新运行安装程序"
      Call LogInstallLine
      Quit
    use_user_dir:
      ${If} $StaleInstallDir == ""
        StrCpy $StaleInstallDir "$INSTDIR"
      ${EndIf}
      StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP_ID}"
      Call TestInstallDirWritable
      ${If} $InstallDirWritable != 1
        StrCpy $R7 "用户目录同样无法写入: $INSTDIR"
        Call LogInstallLine
        MessageBox MB_OK|MB_ICONSTOP "仍然无法写入安装目录：$\r$\n$INSTDIR$\r$\n$\r$\n请检查磁盘空间与写入权限后再试，或点「取消」退出安装。"
        Abort
      ${EndIf}
      StrCpy $R7 "改用用户目录: $INSTDIR"
      Call LogInstallLine
    ${EndIf}
  ${EndIf}
  StrCpy $R7 "安装目录写入测试通过: $INSTDIR"
  Call LogInstallLine

  ; 先解包到安装程序自己的临时目录（退出时 NSIS 会自动清掉），再复制到安装目录
  InitPluginsDir
  SetOutPath "$PLUGINSDIR\app"
  SetOverwrite on
  File /r "${SRC_DIR}\*.*"

  Call CopyAppFiles
  SetOutPath "$INSTDIR"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\卸载 ${APP_NAME}.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0

  WriteRegStr HKCU "Software\${APP_ID}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\${APP_ID}" "Version" "${APP_VERSION}"

  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "Publisher" "${APP_NAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "UninstallString" "$\"$INSTDIR\Uninstall.exe$\""
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "QuietUninstallString" "$\"$INSTDIR\Uninstall.exe$\" /S"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "NoRepair" 1

  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}" "EstimatedSize" "$0"

  ; 上次遗留的旧安装目录（卸载没删干净、写不进去被改换了目录的那个）：
  ; 新版本装好后顺手删掉，免得用户看到两份程序；删不掉（权限不足 / 仍被占用）
  ; 就写进日志并提示手动处理，不影响新版本使用。
  StrCmp $StaleInstallDir "" skip_stale_dir
  StrCmp $StaleInstallDir $INSTDIR skip_stale_dir
  ; 只删确认是旧版萤光笔记安装目录的残留（里面有主程序或卸载器）；
  ; 万一旧路径其实是用户自己的文件夹（只是恰好写不进去），不能动它的东西。
  IfFileExists "$StaleInstallDir\${APP_EXE}" stale_dir_present
  IfFileExists "$StaleInstallDir\Uninstall.exe" stale_dir_present
  Goto skip_stale_dir
  stale_dir_present:
    IfFileExists "$StaleInstallDir\*.*" 0 skip_stale_dir
    ClearErrors
    RMDir /r "$StaleInstallDir"
    IfFileExists "$StaleInstallDir\*.*" 0 stale_dir_removed
      StrCpy $R7 "旧安装目录未能完全删除，需手动清理: $StaleInstallDir"
      Call LogInstallLine
      MessageBox MB_OK|MB_ICONINFORMATION "新版本已安装到：$\r$\n$INSTDIR$\r$\n$\r$\n旧目录里还有文件删不掉（通常是权限不足或仍被占用）：$\r$\n$StaleInstallDir$\r$\n$\r$\n不影响使用，可以稍后手动删除旧目录。"
      Goto skip_stale_dir
    stale_dir_removed:
      StrCpy $R7 "已删除旧的安装目录: $StaleInstallDir"
      Call LogInstallLine
  skip_stale_dir:
SectionEnd

; electron-updater 静默升级会带 --force-run：装完直接拉起新版本。
; 交互安装仍由完成页的「立即运行」负责，不会重复启动。
Function .onInstSuccess
  ${If} ${Silent}
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "--force-run" $R1
    IfErrors done
    Sleep 1000
    Exec '"$INSTDIR\${APP_EXE}"'
    done:
  ${EndIf}
FunctionEnd

; 卸载要删干净。以前这里只做一次 RMDir /r：程序还在托盘里开着、安全软件正扫描、
; 或者安装目录是以前用管理员权限装的而现在没提权，都会让 RMDir 静默失败，留下半截旧文件
; 和（更早版本还留着）注册表 InstallDir——下次安装就被带到那个写不进去的目录里。
; 现在的顺序：先结束进程 → 删快捷方式 → RMDir → 不行再结束进程重试一轮 →
; 还不行（交互卸载）就问要不要以管理员身份重跑卸载器 → 最后兜底登记重启后删除并明确告知。
Section "Uninstall"
  SetShellVarContext current

  ; 是不是「以管理员身份重新运行卸载程序」拉起来的第二次尝试（防止反复提权）
  StrCpy $UninstallRetried 0
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "--elevated-retry" $R1
  ${IfNot} ${Errors}
    StrCpy $UninstallRetried 1
  ${EndIf}

  ; 先让程序自己删启动项，避免卸载后任务管理器里留下一个失效条目
  ClearErrors
  ExecWait '"$INSTDIR\${APP_EXE}" --remove-autostart'

  ; 程序如果还开着，文件被占用会让 RMDir /r 删不掉，先结束进程再删
  nsExec::Exec 'cmd /c taskkill /IM ${APP_EXE} /F >NUL 2>NUL'
  Pop $0
  Sleep 800

  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${APP_NAME}\卸载 ${APP_NAME}.lnk"
  RMDir "$SMPROGRAMS\${APP_NAME}"

  ; 注意：先别删注册表里的 InstallDir——卸载器自己就是靠它找到 $INSTDIR 的，
  ; 先删掉的话，下面「以管理员身份重跑」的新卸载器进程会找不到真正的安装目录。
  RMDir /r "$INSTDIR"
  IfFileExists "$INSTDIR\*.*" 0 uninstall_finished

  ; 第一轮没删干净：可能进程又被拉起或还在退出中，再结束一次进程重试一轮
  nsExec::Exec 'cmd /c taskkill /IM ${APP_EXE} /F >NUL 2>NUL'
  Pop $0
  Sleep 1200
  RMDir /r "$INSTDIR"
  IfFileExists "$INSTDIR\*.*" 0 uninstall_finished

  ; 还是删不掉。已经提权重试过，或者静默卸载（没人能点弹窗）：直接走兜底
  StrCmp $UninstallRetried 1 uninstall_leftover
  ${If} ${Silent}
    Goto uninstall_leftover
  ${EndIf}

  ; 目录若是以前用管理员权限装的，普通权限的卸载器删不动它：问用户要不要提权重跑一次
  MessageBox MB_YESNO|MB_ICONQUESTION "安装目录里还有文件没能删除（通常是权限不足，或仍被安全软件 / 其它程序占用）：$\r$\n$INSTDIR$\r$\n$\r$\n是否以管理员身份重新运行卸载程序，把这些文件删干净？$\r$\n$\r$\n选「否」会登记到下次重启电脑时再清理，旧文件暂时留在目录里。" IDYES uninstall_elevate IDNO uninstall_leftover

uninstall_elevate:
  ClearErrors
  ExecShell "runas" "$EXEPATH" "--elevated-retry" SW_SHOWNORMAL
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONEXCLAMATION "没能以管理员身份重新运行卸载程序（可能取消了 UAC 提示）。"
    Goto uninstall_leftover
  ${EndIf}
  ; 提权的卸载器会接着把文件删干净并清掉注册表，当前这个直接退出
  Quit

uninstall_leftover:
  ; 删不掉的部分登记到下次重启时删除，安装信息照常清掉，并如实告诉用户
  RMDir /r /REBOOTOK "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}"
  DeleteRegKey HKCU "Software\${APP_ID}"
  ${If} ${Silent}
    Goto uninstall_done
  ${EndIf}
  MessageBox MB_OK|MB_ICONINFORMATION "安装目录里还有文件没能删除：$\r$\n$INSTDIR$\r$\n$\r$\n已登记为下次重启电脑时自动清理；如果重启后目录还在，可能是被安全软件占用，可以手动删除。$\r$\n$\r$\n快捷方式和卸载信息已清除。"
  Goto uninstall_done

uninstall_finished:
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}"
  DeleteRegKey HKCU "Software\${APP_ID}"

uninstall_done:
SectionEnd
