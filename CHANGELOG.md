# Changelog

## [0.16.0](https://github.com/unoplat/setu/compare/v0.15.0...v0.16.0) (2027-01-02)


### Features

* **messages:** edit category and tags from the properties panel ([3963ed2](https://github.com/unoplat/setu/commit/3963ed2a8780253453ff923db188bf89702c1915))
* **messages:** edit category and tags from the properties rail ([911941f](https://github.com/unoplat/setu/commit/911941fb749e1065d8cc26fb94cda20104dc0d27))


### Bug Fixes

* **editor:** align the expanded message editor and polish shared editor styles ([536c44d](https://github.com/unoplat/setu/commit/536c44d2153cbf614b4fe22e10c585087aa7ec61))
* **editor:** cap long record descriptions and scroll inside the box ([ba8eecf](https://github.com/unoplat/setu/commit/ba8eecf802c43645680ab5ba37cf29110ed372da))
* **editor:** cap long record descriptions and scroll inside the box ([213ec8a](https://github.com/unoplat/setu/commit/213ec8ae5cedd076d1691a00d1c338ec4589243c))
* **editor:** show the compact box's field style and fade the scrolling toolbar ([d8e5458](https://github.com/unoplat/setu/commit/d8e545816373e6a7ad415876149e9010a17dfb8d))
* **github:** simplify turn-on sync dialog and clarify github tag ([311b0dd](https://github.com/unoplat/setu/commit/311b0dddb7ff65e491ea809ac438041bfb47b31b))
* **github:** simplify turn-on sync dialog and clarify github tag ([e295305](https://github.com/unoplat/setu/commit/e29530551dbdbaa0fea80ffcc2308f5bd04f6933))
* **messages:** give the expanded message editor the shared layout ([9be56c4](https://github.com/unoplat/setu/commit/9be56c4aa20d4c39e60a9b0a0034f428371f9035))

## [0.15.0](https://github.com/unoplat/setu/compare/v0.14.4...v0.15.0) (2027-01-02)


### Features

* **push:** offer notifications on signed-in app entry ([5caaf61](https://github.com/unoplat/setu/commit/5caaf61a2cd6af7f45bc0f157d2f0438589b92de))

## [0.14.4](https://github.com/unoplat/setu/compare/v0.14.3...v0.14.4) (2027-01-02)


### Bug Fixes

* **build:** drop unused jsdom so installs work on Node 24.12 ([59ff28f](https://github.com/unoplat/setu/commit/59ff28fcf62eafbc68222e6abdbb4bf0dee97183))
* **build:** drop unused jsdom so installs work on Node 24.12 ([35bb108](https://github.com/unoplat/setu/commit/35bb108fe3a4952eab9df78ba0f42fa7305d9ec2))
* **github:** clear default roles assigned on GitHub bot creation ([10298a4](https://github.com/unoplat/setu/commit/10298a41e3616ee72c4589c188b828587bc57201))
* **github:** clear default roles assigned on GitHub bot creation ([a0c49eb](https://github.com/unoplat/setu/commit/a0c49eb7ec5d310f15dd2c1b14298a82231106c3))
* **install:** promote GitHub bot and Frappe Cloud fixes to main ([b2cf61b](https://github.com/unoplat/setu/commit/b2cf61b48fda9d1323d2241e41f7a93c65448983))


### Documentation

* **envision:** lead installation with Frappe Cloud Marketplace ([898339a](https://github.com/unoplat/setu/commit/898339acdbb74dc2ea71f3b00f91a4ffbc539635))
* **envision:** lead installation with Frappe Cloud Marketplace ([38d54f7](https://github.com/unoplat/setu/commit/38d54f70ffc69b0e61df898d282ef3588676c30a))


### Code Refactoring

* **github:** lazily provision GitHub bot user via db_insert ([79126e2](https://github.com/unoplat/setu/commit/79126e2aad15aaf5f48bdd9636343804d1e33bb0))
* **github:** lazily provision GitHub bot user via db_insert ([da8cc5d](https://github.com/unoplat/setu/commit/da8cc5dca63a428a4ef713a45525e15dc5b3bd75))

## [0.14.3](https://github.com/unoplat/setu/compare/v0.14.2...v0.14.3) (2027-01-01)


### Bug Fixes

* **build:** publish prebuilt assets for Frappe Cloud installs from main ([11169ac](https://github.com/unoplat/setu/commit/11169ac59e6003c920dc583a6b36f27b99bda5f2))
* **build:** publish prebuilt frontend assets for Pilot installs ([e2f632c](https://github.com/unoplat/setu/commit/e2f632c7e28a9d1b3b9e81fcfe739e67048fe3ce))
* **build:** publish prebuilt frontend assets for Pilot installs ([fa0d466](https://github.com/unoplat/setu/commit/fa0d46691db78a3b7302c1dccf2ddb65732c7d9e))

## [0.14.2](https://github.com/unoplat/setu/compare/v0.14.1...v0.14.2) (2027-01-01)


### Bug Fixes

* **build:** install build tools under NODE_ENV=production ([54746c5](https://github.com/unoplat/setu/commit/54746c5a63a03f96b3d3df324180689dbeee91b0))
* **build:** use Yarn for every JavaScript install and remove Bun ([5b32ec1](https://github.com/unoplat/setu/commit/5b32ec1ff30dc43a1f665e8a65a9cdebd3844f59))
* **build:** use Yarn for every JavaScript install and remove Bun ([3a683b6](https://github.com/unoplat/setu/commit/3a683b6b7df04e3ead05f11383970b7e169e2881))


### Documentation

* use Yarn in the contributing setup steps ([4b550ef](https://github.com/unoplat/setu/commit/4b550ef76661992060e979eda7c36e5dfa74505f))

## [0.14.1](https://github.com/unoplat/setu/compare/v0.14.0...v0.14.1) (2026-12-31)


### Bug Fixes

* **deps:** declare erpnext in [tool.bench.frappe-dependencies] ([57f4273](https://github.com/unoplat/setu/commit/57f4273679d7efa402b34a213314be3d136064ea))
* **deps:** declare erpnext in [tool.bench.frappe-dependencies] ([5b07a3a](https://github.com/unoplat/setu/commit/5b07a3a8ba543079ccd381bfcf6f692f07ac5cd3))

## [0.14.0](https://github.com/unoplat/setu/compare/v0.13.0...v0.14.0) (2026-12-30)


### Features

* **frontend:** add a Pull requests section to projects ([3669a6d](https://github.com/unoplat/setu/commit/3669a6d80549dfeaceb283c6b12bd2b8fffaadd9))
* **frontend:** focus the page's search with S or / ([102be08](https://github.com/unoplat/setu/commit/102be08cdb68b6e708655ab4f27f4ebc229382b0))
* **github:** read and review any pull request of a project ([5959f4a](https://github.com/unoplat/setu/commit/5959f4afd9f4f9ec7c464a830788870872d195c3))
* Pull requests section in each project ([ee1533f](https://github.com/unoplat/setu/commit/ee1533f450f9c9735d21ab717ad07caabe081f72))
* **pwa:** send push notifications to people's devices ([23beafa](https://github.com/unoplat/setu/commit/23beafa22827653261626290f84e6d7e2334a979))
* **pwa:** send push notifications to people's devices ([68f69f5](https://github.com/unoplat/setu/commit/68f69f575c7b063a254e89be8d2fe29c5164e2bc))
* **tasks:** add Backlog status ([f22cfde](https://github.com/unoplat/setu/commit/f22cfdedf4655e0e17ef75bb1134e180e3039f44))
* **tasks:** remove Story task type and add Backlog status ([1f46fc6](https://github.com/unoplat/setu/commit/1f46fc61b8f02e0b7b777e2b8572293ce6ca12aa))


### Bug Fixes

* **frontend:** keep pull request details in view on phones ([2d146f0](https://github.com/unoplat/setu/commit/2d146f013adc644d9b9769b0ce739957a4ab0394))
* **frontend:** keep pull request pages in bounds with long content ([b8387bb](https://github.com/unoplat/setu/commit/b8387bb40417fe53ba2913c7d1a0ce5b181fe3cd))
* **github:** address Frappe lint findings in sync recovery ([b06dcc5](https://github.com/unoplat/setu/commit/b06dcc5452c2a95e43425dd54c90207cfbec49d3))
* **github:** resume recovery across all missing task links ([edfef72](https://github.com/unoplat/setu/commit/edfef7208011755a2c63e1575a5c52bfbe0527ef))
* **github:** resume recovery across all missing task links ([a990710](https://github.com/unoplat/setu/commit/a990710554c8fbde302b1ab2c79f5b1f50ce6248))
* **push:** mark the reviewed user switch for the Frappe linter ([39c9b6e](https://github.com/unoplat/setu/commit/39c9b6e20e97b84b48a436852177af380af85ecf))
* **push:** mark the reviewed user switch for the Frappe linter ([403172f](https://github.com/unoplat/setu/commit/403172fa0c6b6da190be3e47c718eb4718666d69))
* **tasks:** address Story and Backlog review findings ([d1b194a](https://github.com/unoplat/setu/commit/d1b194abd921fa9975a42a5d37b910a8cb76d350))


### Performance Improvements

* **github:** avoid redundant issue and comment conversions ([bec3fc5](https://github.com/unoplat/setu/commit/bec3fc5abd3e54c99bafc045036d0708f595c397))
* **github:** avoid redundant issue and comment conversions ([d52b445](https://github.com/unoplat/setu/commit/d52b4459869432a385e59176d33549ecf93b9cb2))


### Documentation

* describe the Pull requests section and page search shortcut ([485be40](https://github.com/unoplat/setu/commit/485be400e87e07364af5fb8fb2b9a9a1779c40f5))

## [0.13.0](https://github.com/unoplat/setu/compare/v0.12.2...v0.13.0) (2026-12-28)


### Features

* **inbox:** snooze individual notifications until a chosen time ([8067c13](https://github.com/unoplat/setu/commit/8067c1393a7206571b27256b30841c7b083637b4))
* **inbox:** snooze individual notifications until a chosen time ([67f3835](https://github.com/unoplat/setu/commit/67f38351fd1a9a47cb756bf80769f758fd4ae079))
* **projects:** support an optional project lead ([712f238](https://github.com/unoplat/setu/commit/712f23882d75ca086629595722e3e7018f0195c2))
* **projects:** support an optional project lead ([1d56819](https://github.com/unoplat/setu/commit/1d568198d8267f8188e1d48e6449069bdc5744b6))


### Bug Fixes

* **envision:** count a held Ctrl+Enter once ([32e5e39](https://github.com/unoplat/setu/commit/32e5e3914e605ff6091083aab6827060dee377de))
* **envision:** fix create task defaults, mentions, todo editor and phone touch targets ([152d1a6](https://github.com/unoplat/setu/commit/152d1a629b1c34c546235295a68ad53126bac97d))
* **envision:** fix create task defaults, mentions, todo editor and phone touch targets ([3b2eb33](https://github.com/unoplat/setu/commit/3b2eb3366a91472a629f37b531aa8b97438510d0))
* **envision:** fix todo date picker selection, keyboard and phone layout ([091fb9f](https://github.com/unoplat/setu/commit/091fb9f1abef21425d6c0f06d8e5ec9bcf415603))
* **envision:** fix todo date picker selection, keyboard and phone layout ([cd56e5a](https://github.com/unoplat/setu/commit/cd56e5ad50045290330375dd6292e4d81595e8e6))
* **envision:** keep Ctrl+Enter with open menus and calendars, and address review findings ([5ab0ac0](https://github.com/unoplat/setu/commit/5ab0ac056bccb151c773ed691daca66d21d65ddd))
* **message-board:** show the New divider after marking a message unread ([d8ce818](https://github.com/unoplat/setu/commit/d8ce8183d651a20dc222259f144c022b8eccc888))


### Documentation

* **envision:** correct feedback setup, message following and search coverage ([bd3bc35](https://github.com/unoplat/setu/commit/bd3bc35bd2fef0b922858cb3d2fc8434271cfaaa))
* **envision:** document PR reviews, Message Board, open bugs, and v0.12 updates ([58ad984](https://github.com/unoplat/setu/commit/58ad9848788922af01f36384ba686a36356c613b))
* **envision:** document PR reviews, Message Board, open bugs, and v0.12 updates ([cf4bfa2](https://github.com/unoplat/setu/commit/cf4bfa2e7109e15f9636c22ea83320a861213e71))
* **envision:** remove the search spelling correction claim ([6dd590e](https://github.com/unoplat/setu/commit/6dd590e49e07cf962d5c4d7b2e41323c8703dcb4))

## [0.12.2](https://github.com/unoplat/setu/compare/v0.12.1...v0.12.2) (2026-12-23)


### Bug Fixes

* **marketplace:** remove skill symlinks and add Envision screenshots ([e96a834](https://github.com/unoplat/setu/commit/e96a834bf9d672d5f34254205b65c43ce5a4346f))

## [0.12.1](https://github.com/unoplat/setu/compare/v0.12.0...v0.12.1) (2026-12-22)


### Bug Fixes

* **editor:** prevent overlapping menus and preserve pending edits ([5c59010](https://github.com/unoplat/setu/commit/5c5901057bfb784e8ed1379e01e635b66eaff234))
* **frontend:** resolve editor conflicts, protect drafts and migrate hotkeys ([8da2519](https://github.com/unoplat/setu/commit/8da2519a62b322e6fa82d097d71153c6b0115d05))


### Code Refactoring

* **shortcuts:** migrate commands to TanStack Hotkeys v1 ([e058519](https://github.com/unoplat/setu/commit/e058519758273ab245d190ab4efd3627705f9927))

## [0.12.0](https://github.com/unoplat/setu/compare/v0.11.1...v0.12.0) (2026-12-19)


### Features

* **github:** link pull requests to tasks and review as a user ([239cd01](https://github.com/unoplat/setu/commit/239cd0169b78d913f5f75915e38135aca82a4365))
* **github:** link pull requests to tasks and review as a user ([a6dbe09](https://github.com/unoplat/setu/commit/a6dbe09fd5905adc956b66203df5adeb8a3fe84a))
* **github:** reply to PR review threads ([d911e7b](https://github.com/unoplat/setu/commit/d911e7b9c1a2b4bc8e3460012ace218e4a9bcf70))
* **messages:** add project message board ([#150](https://github.com/unoplat/setu/issues/150)) ([344202d](https://github.com/unoplat/setu/commit/344202dc6f5ed4da5716ad3a48cc5551c160b4ca))
* **ui:** include open bugs in Needs You ([f333595](https://github.com/unoplat/setu/commit/f333595d9ca7844730454d00f02539ae4b26a8c6))
* **ui:** include open bugs in Needs You ([0479027](https://github.com/unoplat/setu/commit/047902702cc3891ae35d07fbd0d6c5070f1ca3d1))


### Bug Fixes

* **build:** lock Bench’s Yarn install and drop duplicate shadcn ([20a8386](https://github.com/unoplat/setu/commit/20a8386a7bc3ca93e02edaaf1291fbb192176690))
* **build:** lock Bench’s Yarn install while keeping the shadcn CLI ([7e2885e](https://github.com/unoplat/setu/commit/7e2885e18a58a5a65d028a0b53f79c7ca217027d))
* **build:** preserve the root shadcn CLI in the Yarn lockfile ([87bd191](https://github.com/unoplat/setu/commit/87bd191b532a856c1798be6603cfde8122639c66))
* **github:** keep githubkit client alive across PR review calls ([87040b0](https://github.com/unoplat/setu/commit/87040b0b4481c7eea9626f8f81c4fa22307cf490))
* **github:** keep review drafts on reload, don't retry refused user tokens ([478507a](https://github.com/unoplat/setu/commit/478507ac78f42a1fabd5789f32a940a7d0b9f450))
* **github:** show running checks on linked pull requests ([d986a7a](https://github.com/unoplat/setu/commit/d986a7a91a0e0d4c8751dd7ec2b3481d35b2932d))
* **github:** show why a PR review failed to open ([48b887f](https://github.com/unoplat/setu/commit/48b887fca620d34353b762b9c77d62814bb9dc8f))
* **github:** track and review linked pull requests ([bb30ef9](https://github.com/unoplat/setu/commit/bb30ef97d10f618161fe30a2610678fbe6747287))
* **ui:** tidy task pull request row ([0e75176](https://github.com/unoplat/setu/commit/0e75176c422838e5b541e9272c719fc1187375a0))


### Code Refactoring

* **github:** always show PR progress to project members, drop share toggle ([c69e709](https://github.com/unoplat/setu/commit/c69e70908ca5c5a6211cd4b349ba137ea9474321))

## [0.11.1](https://github.com/unoplat/setu/compare/v0.11.0...v0.11.1) (2026-12-14)


### Documentation

* **envision:** release privacy policy, terms of service, and beta status ([#148](https://github.com/unoplat/setu/issues/148)) ([0ff9191](https://github.com/unoplat/setu/commit/0ff9191367f00489fe7c3892be4fec997d573f60))

## [0.11.0](https://github.com/unoplat/setu/compare/v0.10.0...v0.11.0) (2026-12-14)


### Features

* **api:** add status_since to list_my_tasks rows ([c71a33b](https://github.com/unoplat/setu/commit/c71a33b07d6c31df85d242299781ea21779a3f89))
* **comments:** edit and delete synced comments ([1038956](https://github.com/unoplat/setu/commit/10389560a5c351e8dfc499a158a508714d6bb31c))
* **comments:** edit synced comments and limit Task formatting to GitHub ([a159c3e](https://github.com/unoplat/setu/commit/a159c3ef0b895545c9ff3bdc509ed641614bf823))
* **home:** group Milestones due by project ([acd1ce2](https://github.com/unoplat/setu/commit/acd1ce2b9baac9a8ddaddebaead0d5a61ac27e04))
* **home:** group Needs you by project with four reasons ([f960248](https://github.com/unoplat/setu/commit/f960248a9580e783ab51fc618bc586bd7b8d11ed))
* **home:** group task lists by project ([43a40cb](https://github.com/unoplat/setu/commit/43a40cb94dc194a2c30c31bec6daf26e9ad84c00))
* **home:** replace project list with a Needs you home screen ([bf43609](https://github.com/unoplat/setu/commit/bf4360997cec5dcf16ed6d7aa7066f47a5a3bbe7))
* **home:** replace project list with a Needs you home screen ([bedf423](https://github.com/unoplat/setu/commit/bedf42397bd195fea861e0a68a5ca3a853cb37de))
* **inbox:** group rows by project ([4c6edd4](https://github.com/unoplat/setu/commit/4c6edd4b210333e8dac88c565e379ce0215beedd))
* **my-tasks:** add list view grouped by project ([54c6725](https://github.com/unoplat/setu/commit/54c6725a8ff59ee70d87d376e22cab2177c66c29))
* **pwa:** make Envision installable and reconnect on resume ([116d653](https://github.com/unoplat/setu/commit/116d653c84e33fd72404068eefa7c9e968a8d111))
* **pwa:** make Envision installable and reconnect on resume ([788d8d4](https://github.com/unoplat/setu/commit/788d8d429cefaa3f115b32242459523b05b472aa))
* **releases:** add What's New dialog and update check ([91c6e06](https://github.com/unoplat/setu/commit/91c6e062a61cf09e9aca1e8df885dc3add03b984))
* **releases:** add What's New dialog and update check ([087b17f](https://github.com/unoplat/setu/commit/087b17f7d274d3835bdf4bea3bec236486a3d25a))
* **releases:** keep dev and stable release channels apart in What's new ([37051f8](https://github.com/unoplat/setu/commit/37051f8b33cc89d0964db61fe0546220abe11822))
* **releases:** limit What's new to newer releases and the last five ([cf874ab](https://github.com/unoplat/setu/commit/cf874abf58a7b2752d24d2d8f101ea84ecef41a4))
* **tasks:** add Story, Task, and Bug types ([866d9db](https://github.com/unoplat/setu/commit/866d9db16fe1839f13822f6ae2106440aecbdba6))
* **tasks:** add Story, Task, and Bug types ([70fb307](https://github.com/unoplat/setu/commit/70fb307626c62af470755548bacbb84f9dead803))
* **tasks:** edit subtask status, priority, assignees and due inline ([d14f4d4](https://github.com/unoplat/setu/commit/d14f4d431667f9fa5cbf29974e043d5e5f53fca3))
* **tasks:** edit subtask status, priority, assignees and due inline ([7365852](https://github.com/unoplat/setu/commit/7365852ac3d65a647175703db82db8ba11d57c74))
* **tasks:** edit subtask status, priority, assignees and due inline ([17beeb5](https://github.com/unoplat/setu/commit/17beeb56c9cc1e41e646f190b41c256542db2ef5))
* **tasks:** limit Task formatting to what GitHub renders ([506fd9b](https://github.com/unoplat/setu/commit/506fd9bbbfc65310228a7e53b6447f790e4ba1f2))


### Bug Fixes

* **comments:** patch GitHub comment timestamps, guard Desk edits, and unguard trash sync ([cbc7913](https://github.com/unoplat/setu/commit/cbc7913794da17f3556847e6958dfdfc3d672273))
* **github:** sync a Task only while it carries a sync label ([d0416f6](https://github.com/unoplat/setu/commit/d0416f61bc89f15ab669212e72aaa5816a577fe7))
* **github:** sync a Task only while it carries a sync label ([037ba2d](https://github.com/unoplat/setu/commit/037ba2d5127cb4db95dbf969caf50aae5bce6954))
* **inbox:** navigate mentions to their comments ([483e446](https://github.com/unoplat/setu/commit/483e44632c8c91fefd68f74c60261e9addd80a84))
* **inbox:** navigate mentions to their comments ([766b0c7](https://github.com/unoplat/setu/commit/766b0c778d3ce700719298e737af9f91ea5feb26))
* **navigation:** refine sidebar spacing and todo labels ([7aa85c0](https://github.com/unoplat/setu/commit/7aa85c0b4e8c7e8139bdeac74751caf0fff3de05))
* **navigation:** refine sidebar spacing and todo labels ([39b6c1f](https://github.com/unoplat/setu/commit/39b6c1fecd37fd0d60d78c474316dc4d08ad455d))
* **releases:** mark bundled CHANGELOG read as safe for semgrep ([931d269](https://github.com/unoplat/setu/commit/931d2690e3b24373f7acf8bb535800028d9bb656))
* **sidebar:** add chevron to show project sections without leaving page ([e47d945](https://github.com/unoplat/setu/commit/e47d9459ffded0286f7ad9057c41af34ec3d7fc5))
* **sidebar:** add chevron to show project sections without leaving page ([839ed7f](https://github.com/unoplat/setu/commit/839ed7f8cdd0f3082ebc607c907974d118a69c69))
* **tasks:** keep In Progress, Review and Blocked tasks in their column past the due date ([a70d2d9](https://github.com/unoplat/setu/commit/a70d2d9c2a0028fe22aa11b938dd8b271a90d440))
* **tasks:** keep In Progress, Review and Blocked tasks in their column past the due date ([1ceed22](https://github.com/unoplat/setu/commit/1ceed22c1e4c4590372ba8ac1c045a991879030d))
* **ui:** improve grouped lists and mobile milestone tasks ([#137](https://github.com/unoplat/setu/issues/137)) ([8108003](https://github.com/unoplat/setu/commit/8108003e8166dbf65d7299db3e008023bfff15ac))
* **ui:** keep save errors short and in one place ([95c1807](https://github.com/unoplat/setu/commit/95c1807965de51282b634246cde9111bbeb1d97f))
* **ui:** remove 'Properties save automatically' hint ([042a926](https://github.com/unoplat/setu/commit/042a926ef73519aa41623d809155c8edabc2e1d9))
* **ui:** show refused saves under their field and stop resending them ([f56d6a0](https://github.com/unoplat/setu/commit/f56d6a05af876b7beea3b9402cf3065e183938a4))
* **ui:** show refused saves under their field and stop resending them ([2dcd283](https://github.com/unoplat/setu/commit/2dcd283aa5a09f688a3d38735040b1e4964c6771))


### Documentation

* **envision:** add the Fumadocs site and deploy from main ([4606915](https://github.com/unoplat/setu/commit/4606915c8a725a160165ac9c473a7c9fb536c5b4))
* **envision:** add the Fumadocs site and deploy from main ([33f6e71](https://github.com/unoplat/setu/commit/33f6e71522ba0b25b924f74dc89359d9384c27ee))

## [0.10.0](https://github.com/unoplat/setu/compare/v0.9.0...v0.10.0) (2026-12-08)


### Features

* **access:** add Envision app-level roles and access controls ([fc8f0ca](https://github.com/unoplat/setu/commit/fc8f0ca6648dea018ee04584421cba9af4765e25))
* **access:** add Envision app-level roles and access controls ([50b9874](https://github.com/unoplat/setu/commit/50b9874362460aef5bbb53eea42625d0a8073b9f))
* **access:** add per-project membership and Project/Task permission hooks ([029098d](https://github.com/unoplat/setu/commit/029098d7e58571b1b999f93aa012ccdf071c0d38))
* **access:** limit project creation to admins and follow membership live ([8cea321](https://github.com/unoplat/setu/commit/8cea3218b41a3e5c5dd44c98dfb17e918b28ba31))
* **access:** offer delete only to Envision Administrators ([7d128c2](https://github.com/unoplat/setu/commit/7d128c202149ce59bdc5a9e405b5d14aa4249653))
* **access:** per-project membership for Envision (Layer 2) ([367a569](https://github.com/unoplat/setu/commit/367a5692fc6018ce460cddfc568bb498d40e9989))
* **access:** scope assignee and mention pickers to the project ([e384973](https://github.com/unoplat/setu/commit/e384973c7be11fb60e323d16562f6afa4f3ad115))
* **access:** scope Envision APIs to project members ([025cca9](https://github.com/unoplat/setu/commit/025cca92cbefcb2313cef9bf3c9e9304dddcac15))
* **data:** add TanStack Query client, query keys and Frappe query helpers ([786d703](https://github.com/unoplat/setu/commit/786d703e687257c3d6dede0ec1eecfc7b1c7d6d6))
* **feedback:** add in-app feedback widget and Helpdesk enrollment ([b2f5748](https://github.com/unoplat/setu/commit/b2f5748d485e1ce543b5e91b21ef40152c8cc9be))
* **feedback:** add in-app feedback widget and Helpdesk enrollment ([f447b1a](https://github.com/unoplat/setu/commit/f447b1a8432002ab040fcab7e9d24ace8eae9db3))
* **feedback:** improve feedback setup UX and move forms to TanStack Form + Zustand ([ba79979](https://github.com/unoplat/setu/commit/ba7997911174789b99ac990644ed1b52f1a83555))
* **members:** hide admins and inactive users from Members, and list Envision Administrators ([7307601](https://github.com/unoplat/setu/commit/73076016ad6fe5e0f2a92e7cef5b81e4a9a6a077))
* **members:** manage project members in Project Settings ([5602138](https://github.com/unoplat/setu/commit/5602138f3e1fad6bbdc9a4c6f099d853a5e52a1f))
* **navigation:** add Switch to Desk menu item ([8d4ac7f](https://github.com/unoplat/setu/commit/8d4ac7f1833851e942ee991dd76885e43503a877))
* **navigation:** add Switch to Desk menu item ([edd49be](https://github.com/unoplat/setu/commit/edd49bea8595a2a45bbc615ba310b8bdb8148f59))
* **settings:** read-only list of Envision Administrators ([7ec394e](https://github.com/unoplat/setu/commit/7ec394e746728c837f89fc089fb577524c9da198))
* **todos:** add Basecamp-style personal todo list groups ([bd9a891](https://github.com/unoplat/setu/commit/bd9a891a8fa1b8ba2ac1c02a8b376c73276b0c06))
* **todos:** add Envision Todo DocType and API ([f7d7ea3](https://github.com/unoplat/setu/commit/f7d7ea331b73c3ef75b1b56feddc6ce5c535c1c0))
* **todos:** add My todos page, detail panel, and navigation ([1284d92](https://github.com/unoplat/setu/commit/1284d929ee48f5a131922b070d67949b69526c8b))
* **todos:** add private todo lists and migrate data to TanStack Query ([61d39b9](https://github.com/unoplat/setu/commit/61d39b97a1b1c1a1b9744c719739311c19a44f6c))
* **todos:** full-page todo route and mobile composer on phones ([71923b7](https://github.com/unoplat/setu/commit/71923b70a45c29d2312d27d54732df2e0faaf893))


### Bug Fixes

* **access:** avoid implicit string concatenation in list comprehension ([2b9fae0](https://github.com/unoplat/setu/commit/2b9fae0fbbcb6939ea39bd4e4e1082e5aac60492))
* **access:** balance the brackets in the Task list permission condition ([4d1aa17](https://github.com/unoplat/setu/commit/4d1aa175eb336850926b4ab1ae150ef1aeb3cb98))
* **access:** close cross-project title reads and unassign removed members ([6951698](https://github.com/unoplat/setu/commit/695169872ca0924d141b053045e77ec1be3f5e83))
* **access:** keep member projects per request only, not in Redis ([9d67e6d](https://github.com/unoplat/setu/commit/9d67e6d6ab4b7766bf62708e8f0438121303d7eb))
* **access:** leave the user filter out of share lookups when no user is given ([b124c22](https://github.com/unoplat/setu/commit/b124c229d49eb397a108b264eb99367127a02ce3))
* **access:** stop records moving out of projects the user cannot open ([c285de6](https://github.com/unoplat/setu/commit/c285de626d6ee1691322c05ea95bf290ced4dcbd))
* **auth:** re-run route guards when the signed-in user changes ([bd72207](https://github.com/unoplat/setu/commit/bd72207fdb0ade6a685c12e2612b88e474e04006))
* **editor:** centre expanded writing column and keep toolbar single-row ([6bc83e6](https://github.com/unoplat/setu/commit/6bc83e6393beaf8d382b01d33d0f2a893c12b61a))
* **editor:** preserve text selection when drag-releasing into expanded margin ([a5ec7ce](https://github.com/unoplat/setu/commit/a5ec7ce38774aa0fb060346c02bf7ef2a288df23))
* **editor:** show the / hint only while the description is empty ([d8f9cb8](https://github.com/unoplat/setu/commit/d8f9cb8cb63db32ea2f335a1e41c4cc3a168b04d))
* **envision:** hide shortcut hints on phones and compact expanded description ([f772438](https://github.com/unoplat/setu/commit/f772438c3178767a590e07f2a535e13bd666461e))
* **feedback:** drop invalid raise_exception arg when clearing site token ([db99a95](https://github.com/unoplat/setu/commit/db99a958dbb41f9e601f5c68ae3116b0f1a17f55))
* **feedback:** drop invalid raise_exception arg when clearing site token ([daf797b](https://github.com/unoplat/setu/commit/daf797bf36b97bc7dc24c429599fabe092494b74))
* **feedback:** point default intake module to unoplat_helpdesk.api ([375287c](https://github.com/unoplat/setu/commit/375287c226bfe18a9ea0fc24b38a07e40074c78b))
* **github:** call frappe.model.rename_doc.rename_doc in bot rename patch ([de79abc](https://github.com/unoplat/setu/commit/de79abcc1229080b87611c5bf4d84c19e231d8a7))
* **github:** call frappe.model.rename_doc.rename_doc in bot rename patch ([748f492](https://github.com/unoplat/setu/commit/748f4929f2cc32af2458c0ea305b58a622380c2d))
* **github:** remove default Wiki User role from GitHub sync bot ([95672d1](https://github.com/unoplat/setu/commit/95672d11f1e4d3de23e075c3cf91e7f4936a5585))
* **github:** remove default Wiki User role from GitHub sync bot ([07563d4](https://github.com/unoplat/setu/commit/07563d4f9efc078e5ce1a7dca88c455938b10e40))
* **github:** use .example domain for GitHub sync bot user ([b94a624](https://github.com/unoplat/setu/commit/b94a62490268daee3189a29ea78abb0273176af9))
* **members:** refresh lists on removal and send signed-out tabs to login ([8347319](https://github.com/unoplat/setu/commit/8347319a571be1178b02a839af0e68fdc2f1f092))
* **patches:** call rename_doc with ignore_permissions through frappe.model ([3b57f6a](https://github.com/unoplat/setu/commit/3b57f6a8be1356aa32e9ff59059d87542f49cf00))
* **todos:** enforce if_owner on Envision Todo role permissions ([5e007c8](https://github.com/unoplat/setu/commit/5e007c8ea53d78b97fd10b1d532b24719de14feb))
* **todos:** force inline images in personal todos to be private ([d532ee3](https://github.com/unoplat/setu/commit/d532ee3375eaf1cd8396a2f837e59ffe3261e3b1))
* **todos:** keep every rapid tick with per-todo TanStack mutations ([37f9532](https://github.com/unoplat/setu/commit/37f95325145933b79a9b15480a677c87cdfc9807))
* **todos:** leave after Save and leave and permanently delete todos ([1a76c9b](https://github.com/unoplat/setu/commit/1a76c9be934e5784aa0fdd2b0e3a3718a4b897fd))
* **todos:** list_todos crashes on frappe._dict rows ([e3c1f20](https://github.com/unoplat/setu/commit/e3c1f20f9974119e349dd718a117da490cf91f39))
* **todos:** lock the todo row in set_done so tick and Undo serialise ([429608f](https://github.com/unoplat/setu/commit/429608f575e07e8614d119e8abf6b16152fe8291))
* **todos:** scope quick-add shortcut, master-detail routing, row a11y, and title cap ([91656ee](https://github.com/unoplat/setu/commit/91656ee4f092cd3fc1cf4609b25a2c261c3cc00f))


### Documentation

* **data:** reword SDK hook references in query helper comments ([d7606a0](https://github.com/unoplat/setu/commit/d7606a0dcb95b211a522fe898e9e103dae82641a))
* describe per-project access in PRODUCT.md and comments ([c2c5a55](https://github.com/unoplat/setu/commit/c2c5a55a999198f15970a473c48f52abeaf3a9be))


### Code Refactoring

* **data:** move projects, tasks and record screens to TanStack Query ([96a3e8b](https://github.com/unoplat/setu/commit/96a3e8b0e47378bcad52e11b795c6eee9a0c3690))
* **forms:** use TanStack Form for view forms and useServerAction for GitHub actions ([b573f99](https://github.com/unoplat/setu/commit/b573f99cfa70a7ebcb4be54b9c04cb65f607543b))
* **frontend:** standardize client state and form handling ([444ccab](https://github.com/unoplat/setu/commit/444ccab3030e2f060ac4fee87d54620af1b23cff))
* **inbox:** move the inbox to useInfiniteQuery ([65379bc](https://github.com/unoplat/setu/commit/65379bcc0aca57914bf7d4c40c30e48fecebea39))
* **state:** persist table visibility and keybindings with Zustand persist ([63a5647](https://github.com/unoplat/setu/commit/63a564763994ed4bdb06228cc91a36e64cc4d2c7))
* **state:** standardize overlay and session stores on Zustand with logout reset ([fb94a59](https://github.com/unoplat/setu/commit/fb94a5995de1aea05d7939de59f07c08fb5442a2))
* **todos:** use shared ui controls and phone date drawer ([5712a0e](https://github.com/unoplat/setu/commit/5712a0e76c40b190020c5f9cd4e00e00d8d2a200))

## [0.9.0](https://github.com/unoplat/setu/compare/v0.8.0...v0.9.0) (2026-11-27)


### Features

* improve mobile saved views and sidebar branding ([e1df665](https://github.com/unoplat/setu/commit/e1df665783ad878d9522cf2618d0732c5aa367f7))
* **views:** switch saved views from the mobile header ([5702bb0](https://github.com/unoplat/setu/commit/5702bb05503acc894b196f6203b283fb5e838419))


### Bug Fixes

* **editor:** bind editor typography to design tokens ([b2b3a37](https://github.com/unoplat/setu/commit/b2b3a376a56e4c9478f613f298a4b1f031d42dce))
* **sidebar:** use theme-aware Envision logo ([7d09d1a](https://github.com/unoplat/setu/commit/7d09d1abc3fb8eb682ef21248aea5da195121021))

## [0.8.0](https://github.com/unoplat/setu/compare/v0.7.0...v0.8.0) (2026-11-26)


### Features

* **editor:** add editable Excalidraw drawings ([733558c](https://github.com/unoplat/setu/commit/733558c62b7e75c1fb0c9ee3989053c5a42381d7))
* **editor:** draw Mermaid diagrams from mermaid code blocks ([5680604](https://github.com/unoplat/setu/commit/5680604635b60d6e8838c32ec77a7c28b88c3dd5))


### Bug Fixes

* **github:** fence code blocks longer than any backtick run inside ([7f3c6f4](https://github.com/unoplat/setu/commit/7f3c6f43351956ee26f6a15ad9adf30b50b6bfc8))

## [0.7.0](https://github.com/unoplat/setu/compare/v0.6.0...v0.7.0) (2026-11-25)


### Features

* **editor:** enforce public-only inline images on GitHub-tracked tasks ([41185f5](https://github.com/unoplat/setu/commit/41185f54841a146ad670b7f04f101ebb0e048a1b))
* **github:** expose requires_public_images for tasks and subtasks ([a5fc9ea](https://github.com/unoplat/setu/commit/a5fc9eaff72286960244731a30ced3d9a7b75ddb))
* **records:** save descriptions with a Save button ([54357ff](https://github.com/unoplat/setu/commit/54357ff3d07764ee21731f5a553abd24056f6514))


### Bug Fixes

* **editor:** refresh rewritten inline image URLs after save ([38b0769](https://github.com/unoplat/setu/commit/38b0769f90c60d74e53ad906623ba7aa9ce4ab17))
* **editor:** store inline images on save instead of uploading ([deb6a46](https://github.com/unoplat/setu/commit/deb6a4666391eb38ed04e0ac1ba8d94c674641d1))
* **editor:** store inline images on save, safeguard lifecycle, and enforce public images for GitHub sync ([eb161ac](https://github.com/unoplat/setu/commit/eb161ac92f9e25e7184f65870882b312533d51e9))
* **media:** resolve private image URLs after GitHub conversion ([b65c235](https://github.com/unoplat/setu/commit/b65c23505b82ab98a7a714033dcfb501444b6733))
* **media:** safeguard inline images across undo, paste, and GitHub sync ([479e604](https://github.com/unoplat/setu/commit/479e6043ed5e77ad61d4794da049b00cef12d622))

## [0.6.0](https://github.com/unoplat/setu/compare/v0.5.0...v0.6.0) (2026-11-18)


### Features

* **shell:** add bottom tab bar for phones ([46a2f95](https://github.com/unoplat/setu/commit/46a2f9552fdd7891975f37a8fcb0ff415b0b9fe7))


### Bug Fixes

* **sidebar:** close mobile drawer on navigation ([27f2a28](https://github.com/unoplat/setu/commit/27f2a28bab4f3816b7709dcf03d0af403b5dffda))
* **ui:** improve mobile screen layouts ([e0d1118](https://github.com/unoplat/setu/commit/e0d11188b52f220f8501dda1b24b107397372c04))

## [0.5.0](https://github.com/unoplat/setu/compare/v0.4.3...v0.5.0) (2026-11-09)


### Features

* **tasks:** support cancelling tasks ([73d1dba](https://github.com/unoplat/setu/commit/73d1dba6191bb73d604f6228106d7e00193a167e))
* **tasks:** support cancelling tasks ([7453e15](https://github.com/unoplat/setu/commit/7453e15c9f8e42e03e2a76417c991f79e96576b2))

## [0.4.3](https://github.com/unoplat/setu/compare/v0.4.2...v0.4.3) (2026-11-09)


### Documentation

* update README for released features ([9ce84f8](https://github.com/unoplat/setu/commit/9ce84f88355a78bf9cd66c69c73b6f3fef6e6902))

## [0.4.2](https://github.com/unoplat/setu/compare/v0.4.1...v0.4.2) (2026-11-08)


### Bug Fixes

* **github:** skip issues under closed ancestors ([6ad361f](https://github.com/unoplat/setu/commit/6ad361f2fad16c267842eac5187e16be73d7bb07))
* synchronize GitHub issue parents and record updates ([685fc66](https://github.com/unoplat/setu/commit/685fc667c258a3a19833657ea1fc53d9a3545769))
* synchronize GitHub issue parents and record updates ([041967a](https://github.com/unoplat/setu/commit/041967a4be2dca1775c6d71ed6342a0a7e7dae9e))

## [0.4.1](https://github.com/unoplat/setu/compare/v0.4.0...v0.4.1) (2026-11-08)


### Bug Fixes

* **github:** sync only changed Issue fields ([e245260](https://github.com/unoplat/setu/commit/e245260e822ef34d44dfdd85ab9fa13703b070b0))

## [0.4.0](https://github.com/unoplat/setu/compare/v0.3.0...v0.4.0) (2026-11-08)


### Features

* **editor:** support all heading levels ([891f773](https://github.com/unoplat/setu/commit/891f773c8c24194056eda923a6e68f2e0645a650))
* **frontend:** add GitHub connection, project sync and task Issue UI ([faff18d](https://github.com/unoplat/setu/commit/faff18d8d94ea71df514913afa086fbfa732af24))
* **github:** improve repository selection and settings ([a825d68](https://github.com/unoplat/setu/commit/a825d680351cfc54863a61621a01a58bd23b1b26))
* **github:** rewrite Issue sync on deltas and sync comments ([0b902c6](https://github.com/unoplat/setu/commit/0b902c69706a3cba69616a4039e99bbbdb6ce5af))
* **github:** show GitHub author and link on synced comments ([a60b1bf](https://github.com/unoplat/setu/commit/a60b1bf56a5583db0b45ee815a1ef548697f4240))
* **github:** streamline issue synchronization ([60ebda4](https://github.com/unoplat/setu/commit/60ebda49498886d027f281f6562e7a82e1b518f6))
* **github:** sync Envision tasks with GitHub Issues ([db80051](https://github.com/unoplat/setu/commit/db800512886a0c54e31df25086bdb6409b035774))
* **settings:** organize settings into tabs ([b09ba29](https://github.com/unoplat/setu/commit/b09ba29b22ff7aefa0349ede6577be3ada609ab8))


### Bug Fixes

* **deps:** pin Hishel and sync locked dependencies in CI ([24441c2](https://github.com/unoplat/setu/commit/24441c28d8f9b65c5b6fe2d7c28b88319feca9d8))
* **github:** respect Frappe transaction boundaries ([38d8492](https://github.com/unoplat/setu/commit/38d8492e696c52e47804d92679a59e0b2076f4d4))
* **kanban:** constrain board height and scrolling ([19086a3](https://github.com/unoplat/setu/commit/19086a3b8f8d3a837c63b78235feeb8a1b16aeb1))


### Documentation

* **github:** add ADRs, plans and research for the GitHub integration ([2c801d3](https://github.com/unoplat/setu/commit/2c801d3c1f93d79b42d0670140029327f23f1b42))


### Code Refactoring

* **github:** add data model and link state for delta sync ([6c0ab93](https://github.com/unoplat/setu/commit/6c0ab93e5adad714f368427bbd394bae935526a7))
* **github:** remove per-task disconnect support ([bd2ae9c](https://github.com/unoplat/setu/commit/bd2ae9cc1478b7932d52bbbf25cf71f3f64023da))
* **github:** show delta sync state and retries in the UI ([15e70c3](https://github.com/unoplat/setu/commit/15e70c353d44745a19ec9dacd0fe80ffc4027404))

## [0.3.0](https://github.com/unoplat/setu/compare/v0.2.0...v0.3.0) (2026-10-19)


### Features

* **tasks:** add subtask creation and parent management ([404ce2e](https://github.com/unoplat/setu/commit/404ce2ea5522cb18a4eeaa8f24e683aaa9af3c08))
* **tasks:** let Envision tasks hold subtasks ([fe0af19](https://github.com/unoplat/setu/commit/fe0af194f5471eda465ff8b4950a305d0676f87a))

## [0.2.0](https://github.com/unoplat/setu/compare/v0.1.0...v0.2.0) (2026-10-19)


### Features

* **inbox:** add inbox API over Frappe notification logs ([d9dabca](https://github.com/unoplat/setu/commit/d9dabcac01429188b8dc3f4e074efaa5f909a126))
* **inbox:** add inbox page with live unread badge ([e5a6afa](https://github.com/unoplat/setu/commit/e5a6afa54bfb6c8f82f01ffe1d50b37f1afc5565))

## [0.1.0](https://github.com/unoplat/setu/compare/v0.0.4...v0.1.0) (2026-10-16)


### Features

* **tasks:** add filterable linked task tables ([6f22619](https://github.com/unoplat/setu/commit/6f22619db1b91694153733cdafe629bea9ed54b0))
* **tasks:** add linked task tables and improve layout ([f205fd5](https://github.com/unoplat/setu/commit/f205fd574dd535374bd1079a8c5d88b3122805b9))


### Bug Fixes

* **layout:** contain wide content within the app shell ([1de1cb0](https://github.com/unoplat/setu/commit/1de1cb0e2f47e477e6f450964fc9a5f4b667287a))
* **store:** avoid render-time nuqs ref mutations ([2f34c11](https://github.com/unoplat/setu/commit/2f34c116e860b54704f967bfebac276ba32dd0e0))
* **store:** preserve queued partial URL updates ([55ee3c9](https://github.com/unoplat/setu/commit/55ee3c906bbf6b880c28d3c51f6de4c266584ec5))


### Code Refactoring

* **ui:** adopt semantic typography tokens ([6c359e2](https://github.com/unoplat/setu/commit/6c359e273a439e65520afb199a4d1137e460a9e3))

## [0.0.4](https://github.com/unoplat/setu/compare/v0.0.3...v0.0.4) (2026-10-12)


### Bug Fixes

* **ui:** center select item content vertically ([f921d09](https://github.com/unoplat/setu/commit/f921d09bbad1860d85cf2002117f5aa52ae4c49b))
* **ui:** center select item content vertically ([69e734c](https://github.com/unoplat/setu/commit/69e734cb80fb88bb9a0a0f590ca162917016cd56))


### Code Refactoring

* **ui:** share app-owned frontend controls ([6346afc](https://github.com/unoplat/setu/commit/6346afcb4a323858915cba98f1a33459e3bf6b6d))
* **ui:** share app-owned frontend controls ([08e2379](https://github.com/unoplat/setu/commit/08e237971e9ae2b3ec6b2c3705ba1c9ac546db39))

## [0.0.3](https://github.com/unoplat/setu/compare/v0.0.2...v0.0.3) (2026-10-09)


### Bug Fixes

* **search:** keep Envision index and cached results fresh ([6bb1473](https://github.com/unoplat/setu/commit/6bb14739fa43b2b03ce69c285d0e3dd348eee5ce))
* **search:** translate reconciliation error messages ([3cc5066](https://github.com/unoplat/setu/commit/3cc5066ab8903f9ef3a79c79ad16eae7483cfec6))

## [0.0.2](https://github.com/unoplat/setu/compare/v0.0.1...v0.0.2) (2026-10-08)


### Bug Fixes

* **lint:** stop pre-commit exclude from skipping .github ([035e192](https://github.com/unoplat/setu/commit/035e19266f096bad0ced1beeec0825e172ab486d))
* **lint:** stop pre-commit exclude from skipping .github ([d8e100d](https://github.com/unoplat/setu/commit/d8e100db296d309180584aa3f79c27a83f1c0414))
