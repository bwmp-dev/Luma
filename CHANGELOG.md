# Changelog

## [0.19.0](https://github.com/bwmp-dev/Luma/compare/v0.18.0...v0.19.0) (2027-01-01)


### Features

* add privacy-bounded Aptabase diagnostics ([#44](https://github.com/bwmp-dev/Luma/issues/44)) ([b4ddcf8](https://github.com/bwmp-dev/Luma/commit/b4ddcf87d360516fc59e5a7b77e0917914484603))


### Bug Fixes

* **deps:** update Vite+ and ws to clear high-severity pnpm findings ([12b4c8e](https://github.com/bwmp-dev/Luma/commit/12b4c8e4ac24229fb618e2b841554f8ca443d8f9))
* **deps:** update zbus and zvariant for Cargo audit ([8273196](https://github.com/bwmp-dev/Luma/commit/82731961a7464fa7fac0e12f34d7742052fd3c28))
* **deps:** upgrade dependencies with known vulnerabilities ([#54](https://github.com/bwmp-dev/Luma/issues/54)) ([f3191e1](https://github.com/bwmp-dev/Luma/commit/f3191e130b6f0d7382a8d0f427a711d816989637))
* **desktop:** integrate terminal, workspace and SFTP fixes and clear dependency audits ([c3c103d](https://github.com/bwmp-dev/Luma/commit/c3c103d5f7b965fa6e724fe4ae200f767c5bcbc8))
* **desktop:** keep palette selections stable and reveal overflowing tabs ([2e6d027](https://github.com/bwmp-dev/Luma/commit/2e6d027b48ba861d2aa328e408d01373dec43ec3))
* **hosts:** index folder contents and keep selection within visible results ([9e77c42](https://github.com/bwmp-dev/Luma/commit/9e77c429ba7869b5279ddc3823002dbb5c112614))
* **launcher:** keep picks stable and window large host lists ([15b632a](https://github.com/bwmp-dev/Luma/commit/15b632adae8c8d19377b2ace1ebc0d066f9a9c24))
* make diagnostics expiry test independent of clock epoch ([#46](https://github.com/bwmp-dev/Luma/issues/46)) ([d3f85df](https://github.com/bwmp-dev/Luma/commit/d3f85df121146720ccf98e5e831160d2065741e9))
* **serial:** retain the selected device across scans and reject stale results ([5b40974](https://github.com/bwmp-dev/Luma/commit/5b4097499e9b321b3fbd105601993474c5277c2d))
* **sftp:** bound dispatch and allow cancellation before a transfer starts ([cf42c24](https://github.com/bwmp-dev/Luma/commit/cf42c24841227a2462ca43c04d967c00ad45a5f3))
* **sftp:** preserve path anchors across filtering and validate child names ([d3257c5](https://github.com/bwmp-dev/Luma/commit/d3257c5cb5eeef2fe8ecfce8c88a13387619ae8b))
* **sftp:** protect local app data and refuse rename collisions ([85b70a1](https://github.com/bwmp-dev/Luma/commit/85b70a10471e7e9409cb7d37b7b8d07a6786847b))
* **sftp:** recheck destination metadata before replacing a file ([1096264](https://github.com/bwmp-dev/Luma/commit/109626420ca1ef11e1d0f0dfc533e06af94fd233))
* **snippets:** validate the intended host and terminal launch before writing ([5df35fe](https://github.com/bwmp-dev/Luma/commit/5df35fe4a6aa60bf71dfc10ed75cdca5acd7e396))
* **ssh:** support saved passwords for interactive authentication ([114d5d2](https://github.com/bwmp-dev/Luma/commit/114d5d21d7a64f03e372d19ae4d88910f31992b0))
* **terminal:** scope find controls and focus to the requested session ([42db7b6](https://github.com/bwmp-dev/Luma/commit/42db7b6df5acf9cc75479aecab25b0c34aef8b02))
* **workspace:** preserve pane focus and serialize pending snapshot writes ([1c66c01](https://github.com/bwmp-dev/Luma/commit/1c66c01430e97c716432be13fa78a6a6741af2e3))


### Performance Improvements

* **desktop:** defer workspace and host tools until requested ([8e00d3c](https://github.com/bwmp-dev/Luma/commit/8e00d3c0d306286c5a34d40899eb2db44c9574be))
* **terminal:** load xterm on first use and drop abandoned launches ([674e0f9](https://github.com/bwmp-dev/Luma/commit/674e0f959a1a6bd3b4b05fe8f80232501c96f097))

## [0.18.0](https://github.com/bwmp-dev/Luma/compare/v0.17.1...v0.18.0) (2026-11-08)


### Features

* add confirmation dialogs for delete actions in Identities and Key References ([9c2fbc9](https://github.com/bwmp-dev/Luma/commit/9c2fbc964241771dd5f6dfedd02b3e3abb9e5464))
* **hosts:** add responsive inspector and terminal link handling ([afcc51d](https://github.com/bwmp-dev/Luma/commit/afcc51d594096dae81469c3462703e88dabdb4ce))
* **hosts:** streamline host editing and connection ([1cb22eb](https://github.com/bwmp-dev/Luma/commit/1cb22eb7dfb8ada0ac5a873745ac9f6d51a8c85a))
* improve app design and keyboard workflows ([#42](https://github.com/bwmp-dev/Luma/issues/42)) ([3158b62](https://github.com/bwmp-dev/Luma/commit/3158b625e5915d86ba4531c42c2d9e77b97c7914))
* **macOS:** use native traffic lights in terminal windows ([ad13eb8](https://github.com/bwmp-dev/Luma/commit/ad13eb8143dbb29224b19c00242b11f2bfd7b7f0))
* **mcp:** reuse shared shell tabs for host commands ([71b0dbb](https://github.com/bwmp-dev/Luma/commit/71b0dbb31f21eec155277ee1283f5aee1389b7c9))
* **mobile:** add two-finger terminal scrolling ([180b2b1](https://github.com/bwmp-dev/Luma/commit/180b2b1c0352b48f5a0a45fc3547c712050562dc))
* **sftp:** add local drive picker on Windows ([35eaca7](https://github.com/bwmp-dev/Luma/commit/35eaca788a0641b89b64f7049cdc2cbcbbadf4e4))
* **sftp:** edit remote files in external editors ([006c062](https://github.com/bwmp-dev/Luma/commit/006c062764625b9c028d54e490b080c9fffbf220))
* **tabs:** add settings as a persistent page tab ([d569b92](https://github.com/bwmp-dev/Luma/commit/d569b925f60701c35af1ab6cbb5216b8a1444ef3))
* **terminal:** add shortcuts for ended sessions ([eaa5659](https://github.com/bwmp-dev/Luma/commit/eaa5659e7623925f085fac8ebc7184ffc8f6ac67))
* **windows:** detect and launch WSL distributions ([cccf607](https://github.com/bwmp-dev/Luma/commit/cccf607b1325c9e7f97e23297c67b1b168528ddf))


### Bug Fixes

* **ci:** normalize release metadata for Xcode Cloud merges ([f9b94aa](https://github.com/bwmp-dev/Luma/commit/f9b94aa0501364ca5404cddf5a1ddd150bd83ebe))
* clean up deleted runtime state and bound transfer history ([1c0381b](https://github.com/bwmp-dev/Luma/commit/1c0381b02a50ee8f710e555b9e363e3f76d51f32))
* **ios:** expose glass tab bar plugin entry point ([fabf1bc](https://github.com/bwmp-dev/Luma/commit/fabf1bc59f3a0f58c176c2c143569ae02b7b7dd4))
* **ios:** prevent misaligned host dylibs in release builds ([80a4df8](https://github.com/bwmp-dev/Luma/commit/80a4df8ccb5dff545a75bd441d60da1a828201ec))
* **keymap:** show configured close-pane shortcut ([d0e2c7a](https://github.com/bwmp-dev/Luma/commit/d0e2c7a2041d54fc98bff4d2608fa7579082d8e7))
* resolve mobile sync, WebDAV folders, and empty workspace issues ([afa38ba](https://github.com/bwmp-dev/Luma/commit/afa38ba1d3b8588462edc1e7b70d1405e354f76f))
* **sftp:** handle Windows drive and share roots ([14b50cb](https://github.com/bwmp-dev/Luma/commit/14b50cb25570aced2c4198e9723bb20f9b005095))
* **ssh:** avoid Instant underflow in expired scan test ([35f1ea8](https://github.com/bwmp-dev/Luma/commit/35f1ea8f2736a0b939e9128372e99d0c602e2bfc))
* **ssh:** move session control events off terminal output ([3c0b6a6](https://github.com/bwmp-dev/Luma/commit/3c0b6a6e8a7bc97ba27c2eefc0f2c6e928a7212b))
* **sync:** track rapid changes and handle startup deep links ([0512ee6](https://github.com/bwmp-dev/Luma/commit/0512ee6c156a25faaea8969ab3b7bef10a9ad62e))
* **tabs:** keep terminal view when tabs detach or close ([0b1141b](https://github.com/bwmp-dev/Luma/commit/0b1141b9a4ce4ab735f33406a1dce74e235ca091))
* **tauri:** remove app command permission ACLs ([d844944](https://github.com/bwmp-dev/Luma/commit/d84494445b7241c63e59a9203d5f51fe14ea5aaf))
* **terminal:** prevent duplicate WebView2 paste ([fc1eeef](https://github.com/bwmp-dev/Luma/commit/fc1eeef7c0da14fcf7621781d012b62204738d4d))
* **terminal:** use native clipboard for paste ([4cce982](https://github.com/bwmp-dev/Luma/commit/4cce982dec1ab0b77eb17657d22bb9f2b7daa829))
* **web-preview:** support listener discovery on Windows ([9ce9559](https://github.com/bwmp-dev/Luma/commit/9ce9559798a5f75571cfa6d0e00742054b61fb5f))
* **windows:** gate WSL shell kind to Windows ([1d361fc](https://github.com/bwmp-dev/Luma/commit/1d361fc90bcfefb892f212f85daf3be5663aca88))
* **windows:** keep titlebar draggable with full tab rows ([f2fff2d](https://github.com/bwmp-dev/Luma/commit/f2fff2dccf9f1c11bfda79c04497360d0e20e6bc))

## [0.17.1](https://github.com/bwmp-dev/Luma/compare/v0.17.0...v0.17.1) (2026-09-04)


### Bug Fixes

* **sftp:** bound retained transfer records ([e0151c1](https://github.com/bwmp-dev/Luma/commit/e0151c144bcae58dc4d07f03d6a3d95d7b159985))

## [0.17.0](https://github.com/bwmp-dev/Luma/compare/v0.16.0...v0.17.0) (2026-09-04)


### Features

* **account:** add account management link and remove autocomplete ([#24](https://github.com/bwmp-dev/Luma/issues/24)) ([6e8ede6](https://github.com/bwmp-dev/Luma/commit/6e8ede6a41fc5d08e7162d429d97f7f8fae5a4aa))
* add account deletion and mobile release packaging ([5135613](https://github.com/bwmp-dev/Luma/commit/5135613004d3f02a2e2180a24c8fc7cb32e486ae))
* **import:** support PuTTY hosts and key conversion ([55d033b](https://github.com/bwmp-dev/Luma/commit/55d033b3181fb0a950005423449679e0fb2f9fda))
* **in-app browser:** add support for opening URLs in an in-app browser ([424cc33](https://github.com/bwmp-dev/Luma/commit/424cc335fe70c3f1e1a9a844c1c67af907807b7b))
* **mcp:** implement grant management and approval dialogs ([75a83bd](https://github.com/bwmp-dev/Luma/commit/75a83bda90f77dd206103b389cfdff25e7b8b3a7))
* **mcp:** run commands through SSH exec sessions ([99904e4](https://github.com/bwmp-dev/Luma/commit/99904e44d91b79d92163ff7bb943a365d0c6a54b))
* **mobile:** add touch terminal text selection ([e323133](https://github.com/bwmp-dev/Luma/commit/e3231333e18e7f3d662fd3004262b044f6844f15))
* **release:** publish signed Android bundle ([8b98d75](https://github.com/bwmp-dev/Luma/commit/8b98d7597e901e51d7eb6f6b7ed795888de44e04))
* **screenshots:** capture App Store shots from the iOS Simulator ([#22](https://github.com/bwmp-dev/Luma/issues/22)) ([cb7b45a](https://github.com/bwmp-dev/Luma/commit/cb7b45a8ae1d87ae8fa84a93046dc586634f565b))
* **sftp:** implement clipboard functionality for file transfers ([bbbf500](https://github.com/bwmp-dev/Luma/commit/bbbf500b892cb25faddd1cff9697c9e6f8983798))
* **sftp:** implement virtual row windowing for improved file browsing performance ([0c29d29](https://github.com/bwmp-dev/Luma/commit/0c29d2931292899c21d0a6796890c9811aff565c))
* **sync:** implement automatic sync settings and foreground handling ([25c6713](https://github.com/bwmp-dev/Luma/commit/25c6713ac1b495b1720d4984eaf22d298bb7e1ad))
* **updater:** add nightly release channel and native update flow ([ca19716](https://github.com/bwmp-dev/Luma/commit/ca197169b2cbb7f9ae80550b7e70c14c8dd072dd))


### Bug Fixes

* **android:** exclude iOS plugin from Gradle packaging ([b496156](https://github.com/bwmp-dev/Luma/commit/b4961567344e3ef4462f0f765250e0f1faf7e053))
* **deps:** override vulnerable nanoid and undici versions ([8a28d72](https://github.com/bwmp-dev/Luma/commit/8a28d72d2ace6ff988d268f3899bf167ffdbdc99))
* gate desktop-only PuTTY commands on mobile ([ccc445f](https://github.com/bwmp-dev/Luma/commit/ccc445f38a5f57ce57db496687280faf873d4f9b))
* **import:** improve PuTTY discovery and import feedback ([b5157b7](https://github.com/bwmp-dev/Luma/commit/b5157b75d8032d35ba5dccbf9359ef6ff78b780c))
* **import:** make PPK fixture tests line-ending safe ([cbea92f](https://github.com/bwmp-dev/Luma/commit/cbea92fcebffdad5fdc88ff0664f63038b97240e))
* **ios:** gate desktop MCP terminal taps ([24810b9](https://github.com/bwmp-dev/Luma/commit/24810b913c2120cce211f3333c50f0fa90513aa9))
* **ios:** normalize picker paths and support file downloads ([#26](https://github.com/bwmp-dev/Luma/issues/26)) ([aab89bc](https://github.com/bwmp-dev/Luma/commit/aab89bcf300994c07238e15c9e49913cef191f1f))
* **ios:** raise minimum deployment target to iOS 15 ([9f4e7b6](https://github.com/bwmp-dev/Luma/commit/9f4e7b656b03b303efb9b38075b6815b1982c472))
* **mobile:** improve file access and native tab bar handling ([eaf14e2](https://github.com/bwmp-dev/Luma/commit/eaf14e2f24be8a715d71204600d241b18f901d7d))
* **mobile:** render previews from session terminals ([bb8241d](https://github.com/bwmp-dev/Luma/commit/bb8241dd92f67fabc10254d02b7119ceac2de85c))
* **mobile:** scale terminal previews from source rendering ([7d7fbbc](https://github.com/bwmp-dev/Luma/commit/7d7fbbc83a109e2a70d2d07d4415c390bcf90307))
* **nightly:** adjust bundles for MSI and NSIS compatibility in nightly builds ([362e7bb](https://github.com/bwmp-dev/Luma/commit/362e7bb30d8edbae0134c93ba1d1e5eb0887e98e))
* preserve account component formatting ([7b675de](https://github.com/bwmp-dev/Luma/commit/7b675de2976cd331b22f161f29c7464dedfc8a85))
* **release:** target repository when publishing nightly ([99f8232](https://github.com/bwmp-dev/Luma/commit/99f823202ae80f2dafab49e8c8e6c5483090145a))
* **sftp:** reject concurrent transfers to same destination ([c3be8ea](https://github.com/bwmp-dev/Luma/commit/c3be8eaabd65e5c98bb052ee0de43feb2d123ab2))
* **workflows:** remove version specification for pnpm action ([ed1dff4](https://github.com/bwmp-dev/Luma/commit/ed1dff47bb0269119ed8ba3941a30b319f4049e6))

## [0.16.0](https://github.com/bwmp-dev/Luma/compare/v0.15.0...v0.16.0) (2026-08-02)


### Features

* **privacy:** add PrivacyInfo.xcprivacy file and update privacy disclosures ([484798e](https://github.com/bwmp-dev/Luma/commit/484798e08c0a37112afc35bf144edd37f227623d))

## [0.15.0](https://github.com/bwmp-dev/Luma/compare/v0.14.2...v0.15.0) (2026-08-02)


### Features

* add CI scripts for iOS build process and update project configurations ([7327607](https://github.com/bwmp-dev/Luma/commit/73276077e6058dbf07250f41dd4c2265e9190890))
* add iOS Live Activity support for monitoring SSH connections and file transfers ([0c77a52](https://github.com/bwmp-dev/Luma/commit/0c77a52d02ae5fa967bb2a6da79039f9d06e24bc))
* add server monitoring, resilient sessions, and remote development tooling ([25e8e44](https://github.com/bwmp-dev/Luma/commit/25e8e44d0d73ceef3b3de453d711dd67922fcbe1))
* add server monitoring, resilient sessions, and remote development tooling ([25e8e44](https://github.com/bwmp-dev/Luma/commit/25e8e44d0d73ceef3b3de453d711dd67922fcbe1))
* **analytics:** add consent-gated anonymous product analytics ([0f94f03](https://github.com/bwmp-dev/Luma/commit/0f94f03714d93cb7f9c6d8c6874b11b0d9cd8520))
* **appearance:** integrate system appearance handling into mobile components and update related styles ([5520992](https://github.com/bwmp-dev/Luma/commit/5520992cfae94a04d187b8be83539870d91a0a36))
* **desktop:** add external links for website, GitHub, issues, and Discord in settings ([f630f80](https://github.com/bwmp-dev/Luma/commit/f630f80ff77a0684959d545d6c3d812bd0b0d230))
* enhance agent inbox with heuristic event detection ([e35575f](https://github.com/bwmp-dev/Luma/commit/e35575f1439ab60935ce6767cad57a082cbe43d3))
* enhance mobile terminal experience with keyboard assistant and accessory bar ([93bb639](https://github.com/bwmp-dev/Luma/commit/93bb639a23a7ddd5bf2b4d42a8af6e94bc912dde))
* enhance version extraction logic in ci_pre_xcodebuild.sh for better build consistency ([e0b7bec](https://github.com/bwmp-dev/Luma/commit/e0b7bec6bee70b009eed557f24983acbf4fd1055))
* implement context menus for mobile sessions and SFTP entries, enhance user selection behavior ([f46fe09](https://github.com/bwmp-dev/Luma/commit/f46fe0925388c549cf17b2ab7df9d3567f07a018))
* improve keyboard accessory handling for first responders in LumaKeyboardAssistant ([00ebb56](https://github.com/bwmp-dev/Luma/commit/00ebb561b51e668891e704349de1960fc03ddb4d))
* **mobile:** add external links for Discord, GitHub, and website in mobile UI ([d104092](https://github.com/bwmp-dev/Luma/commit/d1040928395fc9ccddf449755f6f3616dc9121f0))
* **mobile:** add grouped mobile host editor ([2247a76](https://github.com/bwmp-dev/Luma/commit/2247a768c04f8415711a76e216f6d8b4dc933612))
* **mobile:** add live session previews and related settings in mobile UI ([4653120](https://github.com/bwmp-dev/Luma/commit/46531203f699ec2227bbe72ed1796ac3b991b978))
* **mobile:** add touch gesture settings for arrow keys and Tab in terminal ([3fc03b6](https://github.com/bwmp-dev/Luma/commit/3fc03b6c169368d9cf9588692ca0858b68de7169))
* **mobile:** bring server monitoring and the agent inbox to the mobile shell ([0fa35ab](https://github.com/bwmp-dev/Luma/commit/0fa35abc045187ab3a01696adb2a4fbf61ae60ae))
* **mobile:** implement shared-terminal collaboration and enhance mobile UI components ([6b3f222](https://github.com/bwmp-dev/Luma/commit/6b3f222877079271eed8c7b6fd0c6966529f099e))
* **permissions:** add vault management commands to existing and mobile command permissions ([e551471](https://github.com/bwmp-dev/Luma/commit/e551471ac2bcd5711f7cae6f2f070639fd3c3307))
* **port-forwarding:** enable port forwarding and add mobile command permissions for tunnels ([be57e8d](https://github.com/bwmp-dev/Luma/commit/be57e8d5421ae0d4b03e355a096855b98a6c750f))
* **server-stats:** add an agentless server dashboard over SSH ([25e8e44](https://github.com/bwmp-dev/Luma/commit/25e8e44d0d73ceef3b3de453d711dd67922fcbe1))
* **sftp:** copy files directly between two connected hosts ([d102513](https://github.com/bwmp-dev/Luma/commit/d10251362f585ab77da48a08b21b8a5317ab1fc8))
* **sync:** implement vault key sealing and management ([d87690d](https://github.com/bwmp-dev/Luma/commit/d87690d6810827dde856fbfc06406d8c38e70787))
* **tab-bar:** add ios-glass-tabbar plugin with permissions and initial setup ([e92daf7](https://github.com/bwmp-dev/Luma/commit/e92daf7096670f46488379e925f21a4de7304923))
* **tab-bar:** add tab bar lab command and enhance diagnostics in mobile settings ([549230e](https://github.com/bwmp-dev/Luma/commit/549230e29a1efcfe83ca053b3ab4b47d88552b51))
* unify mobile terminal rendering and font setup ([5c6350d](https://github.com/bwmp-dev/Luma/commit/5c6350de93d097fccfb22687ea5043b841f3f643))
* update .gitignore and ci_build_rust.sh for asset management and build process ([9b729fe](https://github.com/bwmp-dev/Luma/commit/9b729feeb4fcff218db0906d2738a204e97d6112))
* update ExportOptions.plist to use app-store-connect method ([3c1210a](https://github.com/bwmp-dev/Luma/commit/3c1210ab913a47b40b01f19cb6da9d69b411f14c))
* **vaults:** enhance VaultRow to support sharing functionality and improve sync configuration handling ([625df9c](https://github.com/bwmp-dev/Luma/commit/625df9c8d934fcba06951e0bf9cd34cf47301b70))
* **vaults:** refactor mobile settings to integrate vault management and update navigation ([bd30451](https://github.com/bwmp-dev/Luma/commit/bd30451e11056ff30e06346d0b408f8deb223644))
* **website:** add Discord support links to Footer and Support components ([718cfa5](https://github.com/bwmp-dev/Luma/commit/718cfa56bb139de4378ff8f3269ba2427de7ef01))


### Bug Fixes

* add ITSAppUsesNonExemptEncryption key to Info.plist and project.yml ([70d2ff3](https://github.com/bwmp-dev/Luma/commit/70d2ff37d0787ae128ff9b87b0e77b57dcbb945e))
* build Tauri Rust library in Xcode Cloud ([ba71c06](https://github.com/bwmp-dev/Luma/commit/ba71c0629189e01bdf548e881d83a5f19250e2b3))
* improve rustup installation process with error handling and cleanup ([42bf952](https://github.com/bwmp-dev/Luma/commit/42bf95231d455ff1182c3b06cc85d406d8a1f925))
* ios? ([93ef5a5](https://github.com/bwmp-dev/Luma/commit/93ef5a50327838bccaa61848acfac99db1c5b167))
* **macOS:** bundle Icon Composer assets for app icons ([272fcfd](https://github.com/bwmp-dev/Luma/commit/272fcfdbb0643daaf4080cb35e3da62e2fb2a467))
* stage frontend assets for Xcode Cloud ([db4f193](https://github.com/bwmp-dev/Luma/commit/db4f193dd15a391a81ced4be9ad5317e8d063caa))
* update cargo build arguments for custom protocol and correct release endpoint URL ([03dc46f](https://github.com/bwmp-dev/Luma/commit/03dc46fe780efdd05ea9daff1639bf8f977a237d))
* update iOS build settings and improve project configuration ([acc8286](https://github.com/bwmp-dev/Luma/commit/acc8286ee22a8fea50aa5ca519b65ec843e60878))
* vault switcher dropdown not working ([8fdcb2f](https://github.com/bwmp-dev/Luma/commit/8fdcb2f37d030bb9cd32fd5dddb61d73d3012396))

## [0.14.2](https://github.com/bwmp-dev/Luma/compare/v0.14.1...v0.14.2) (2026-07-25)


### Bug Fixes

* z-index values for broadcast and logging indicators in PaneView component ([67492de](https://github.com/bwmp-dev/Luma/commit/67492deb96f42a6ca253aac5ae383f5a180bcfcd))

## [0.14.1](https://github.com/bwmp-dev/Luma/compare/v0.14.0...v0.14.1) (2026-07-25)


### Bug Fixes

* correct path for SQL migration files in .gitattributes ([d54cb33](https://github.com/bwmp-dev/Luma/commit/d54cb332d638d3474c949f33896e3daca57bc98a))
* update beforeBuildCommand to include shared build step ([3ca311e](https://github.com/bwmp-dev/Luma/commit/3ca311e908dc60ab1dcfd30a85813fd74d69133e))

## [0.14.0](https://github.com/bwmp-dev/Luma/compare/v0.13.0...v0.14.0) (2026-07-25)


### Features

* add script to compile Apple icon and update destination path ([b66a1c2](https://github.com/bwmp-dev/Luma/commit/b66a1c2ada87d898b731acc2de68552ec35c518c))

## [0.13.0](https://github.com/bwmp-dev/Luma/compare/v0.12.0...v0.13.0) (2026-07-25)


### Features

* add encrypted multi-instance collaboration infrastructure ([eb201b1](https://github.com/bwmp-dev/Luma/commit/eb201b14b5dad1918f1d7814815f58e7c197d9b2))
* add Luma theme for Keycloak login ([2423511](https://github.com/bwmp-dev/Luma/commit/2423511d53cd69d7ea7aaa5404bf6739bb486305))
* **collaboration:** implement collaboration features including device identity management, room invites, and capability handling ([d5ac989](https://github.com/bwmp-dev/Luma/commit/d5ac989a239f45bb91ceb70ed190606fd9f16148))
* enhance collaboration store to manage multiple runtimes ([580482c](https://github.com/bwmp-dev/Luma/commit/580482c6518b25fa85a513bf5e25b2d686cc5ea5))
* enhance tab drag functionality ([580482c](https://github.com/bwmp-dev/Luma/commit/580482c6518b25fa85a513bf5e25b2d686cc5ea5))
* implement pane movement and detachment functionality ([580482c](https://github.com/bwmp-dev/Luma/commit/580482c6518b25fa85a513bf5e25b2d686cc5ea5))
* improve UI store for new tab handling ([580482c](https://github.com/bwmp-dev/Luma/commit/580482c6518b25fa85a513bf5e25b2d686cc5ea5))
* remove iCloud Drive support and update sync provider options ([5d3005b](https://github.com/bwmp-dev/Luma/commit/5d3005b325f706b0868ed103a0edef0052cb255b))


### Bug Fixes

* update website metadata for better SEO ([580482c](https://github.com/bwmp-dev/Luma/commit/580482c6518b25fa85a513bf5e25b2d686cc5ea5))

## [0.12.0](https://github.com/bwmp-dev/Luma/compare/v0.11.0...v0.12.0) (2026-07-24)


### Features

* add mobile screenshot capture and enhance terminal content for narrow viewports ([b95de4d](https://github.com/bwmp-dev/Luma/commit/b95de4d7f1198b27bc3e95952fb4e3be74a24d00))
* add notarization and staple process for macOS DMG in release workflow ([1bd8c4f](https://github.com/bwmp-dev/Luma/commit/1bd8c4fdd7a96ddfffe16775b6e755dce6d5fdff))

## [0.11.0](https://github.com/bwmp-dev/Luma/compare/v0.10.0...v0.11.0) (2026-07-24)


### Features

* add iCloud Drive support for synchronization and update related configurations ([32ae1b6](https://github.com/bwmp-dev/Luma/commit/32ae1b6ecf17ea458a1bd09ea32b1d893b22bc5f))
* **branding:** add Icon Composer assets for Liquid Glass app icon ([717cdf1](https://github.com/bwmp-dev/Luma/commit/717cdf190d7562f9d66612814626a885333f612f))
* implement iCloud Drive support and update related configurations ([bd36a0b](https://github.com/bwmp-dev/Luma/commit/bd36a0bd659443470b3b00747ac157e6bec8aa7f))

## [0.10.0](https://github.com/bwmp-dev/Luma/compare/v0.9.0...v0.10.0) (2026-07-23)


### Features

* add iPad screenshot capture script ([4ae18b6](https://github.com/bwmp-dev/Luma/commit/4ae18b622e85db463185be206e6a97a574cae7ee))
* add macOS signing and notarization steps to release workflow ([8505edf](https://github.com/bwmp-dev/Luma/commit/8505edfc23eb8d93d6ebb1bfa3a38a169b6dbe1d))

## [0.9.0](https://github.com/bwmp-dev/Luma/compare/v0.8.0...v0.9.0) (2026-07-22)


### Features

* enhance mobile support and add troubleshooting page ([437f0c3](https://github.com/bwmp-dev/Luma/commit/437f0c351f0dd733997bba4ff13b4e11c6d00c36))
* update iOS version to 0.8.0 and improve shell script for build process ([5db7209](https://github.com/bwmp-dev/Luma/commit/5db7209c56948c55e7bffc3a2715332df28acf1c))
* update luma version to 0.8.0 and conditionally include modules for non-iOS/Android platforms ([94c6515](https://github.com/bwmp-dev/Luma/commit/94c651539326ebd823f07c909b7ce4a6549870b2))
* **website:** initial commit ([9fbfa7e](https://github.com/bwmp-dev/Luma/commit/9fbfa7e1654160af7127c1c9e1b1e1985f4c56bb))

## [0.8.0](https://github.com/bwmp-dev/Luma/compare/v0.7.0...v0.8.0) (2026-07-21)


### Features

* add identity management features including syncing and UI updates ([b6cb523](https://github.com/bwmp-dev/Luma/commit/b6cb523e862e68f6c798cd1cdb105cb3659b1851))
* add iOS support and update project configuration for Luma ([9fc0924](https://github.com/bwmp-dev/Luma/commit/9fc09247c27fbe2979fd5c0b7c89b55f6bb2cd32))
* MOBILE SUPPORT???? ([967868e](https://github.com/bwmp-dev/Luma/commit/967868e263a8490fcc8e092aab1b0fa4efaa3596))
* update luma version to 0.7.0 in Cargo.lock and Cargo.toml ([8732992](https://github.com/bwmp-dev/Luma/commit/8732992e110113c41fe4fbf1fa5fbb8daa808c8c))

## [0.7.0](https://github.com/bwmp-dev/Luma/compare/v0.6.0...v0.7.0) (2026-07-19)


### Features

* add 12 terminal, SSH, and SFTP productivity features ([32ed9a1](https://github.com/bwmp-dev/Luma/commit/32ed9a11a6216cdeacfee3a48b892a29f5901643))
* update luma version to 0.6.0 in Cargo.lock and Cargo.toml ([706f853](https://github.com/bwmp-dev/Luma/commit/706f853bd8064b635e8657ca864442e1d282081c))

## [0.6.0](https://github.com/bwmp-dev/Luma/compare/v0.5.0...v0.6.0) (2026-07-18)


### Features

* update version to 0.5.0 and enhance close handling in session management ([2bde6fe](https://github.com/bwmp-dev/Luma/commit/2bde6fe72827c85b43d6bd8c7bc875ab00c46b66))

## [0.5.0](https://github.com/bwmp-dev/Luma/compare/v0.4.0...v0.5.0) (2026-07-18)


### Features

* add audit.toml for advisory management and .gitattributes for SQLx migration stability ([52e85d6](https://github.com/bwmp-dev/Luma/commit/52e85d6dcd6fbe520c22b34d480be6ba85176bae))
* add terminalManager tests for spawn races and session handling ([9b7a88d](https://github.com/bwmp-dev/Luma/commit/9b7a88d7a1f08755e4b0e88c3b4ca9b3fec5195a))
* enhance session management with new features and improve error handling ([9ec74ef](https://github.com/bwmp-dev/Luma/commit/9ec74effbacff2fe8fe8139fe014a7c81ed74041))
* Implement embedded SSH backend and enhance askpass functionality ([7293d71](https://github.com/bwmp-dev/Luma/commit/7293d71a6cf3f7f4062f7fe8e3588def49d5173e))
* implement waitFor function to enhance polling mechanism in session tests ([c89a14b](https://github.com/bwmp-dev/Luma/commit/c89a14bdbdd3cb664015b61254f8854e07ff15cc))

## [0.4.0](https://github.com/bwmp-dev/Luma/compare/v0.3.0...v0.4.0) (2026-07-17)


### Features

* implement migration recovery to handle checksum drift without data loss ([3554865](https://github.com/bwmp-dev/Luma/commit/35548659dcebafb9713319d145b4dfa933403e0c))

## [0.3.0](https://github.com/bwmp-dev/Luma/compare/v0.2.0...v0.3.0) (2026-07-17)


### Features

* update .gitignore to exclude Tauri configuration files ([e6206a0](https://github.com/bwmp-dev/Luma/commit/e6206a0c137031f8b316de2f4ef9a24e65dbb410))

## [0.2.0](https://github.com/bwmp-dev/Luma/compare/v0.1.0...v0.2.0) (2026-07-17)


### Features

* add conditional compilation for find_in_path function on Windows ([0071a76](https://github.com/bwmp-dev/Luma/commit/0071a76dc6dfbd6c52ddbe3891e48de1079df123))
* add passphrase handling for SSH keys and derive public key functionality ([aa7d208](https://github.com/bwmp-dev/Luma/commit/aa7d20894e65d2644acc5f54a7e00cfe11caf216))
* add SFTP support and SSH enhancements ([3088d97](https://github.com/bwmp-dev/Luma/commit/3088d97540b6faf9e386d02a672dd090688a4aa5))
* implement hooks and state management for hosts, port forwards, snippets, and sync functionality ([7c039ee](https://github.com/bwmp-dev/Luma/commit/7c039eea2d9c4823be26dce445942d54927f1a5d))
* implement Release Please configuration and workflow for automated releases ([4141fa2](https://github.com/bwmp-dev/Luma/commit/4141fa22ef77a013dcf3a3a97a945dcb35e04c71))
* implement workspace snapshot persistence and updater features ([8218b2c](https://github.com/bwmp-dev/Luma/commit/8218b2cb723b3cd0a67cefe981bbb43773e3ebc9))
* update Tauri build configuration to use external config file ([550fe68](https://github.com/bwmp-dev/Luma/commit/550fe687c8a32d07147467d9bd8f431037f9e820))
