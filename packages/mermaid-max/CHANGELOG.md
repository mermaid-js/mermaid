# @mermaid-js/mermaid-max

## 13.0.0-beta.3

### Patch Changes

- [#9368](https://github.com/mermaid-js/mermaid/pull/9368) [`991c632`](https://github.com/mermaid-js/mermaid/commit/991c632322a63acd8ae398487b8682220709de49) Thanks [@aloisklink](https://github.com/aloisklink)! - fix: the `cdnBase` option of `initialize()` is disabled. Lazy chunks of the CDN ES module builds always load from the folder the entry was loaded from; `cdnBase` is now an unknown config key and has no effect. To use a mirror, load `mermaid.esm.min.mjs` itself from it.

- Updated dependencies [[`6103a28`](https://github.com/mermaid-js/mermaid/commit/6103a28a58d5291dca1ed740423bf4c226f3d781), [`021cfdf`](https://github.com/mermaid-js/mermaid/commit/021cfdf02595c51e63cd58f2d242f3804ab551e4), [`991c632`](https://github.com/mermaid-js/mermaid/commit/991c632322a63acd8ae398487b8682220709de49), [`e27ea77`](https://github.com/mermaid-js/mermaid/commit/e27ea775dce85486170927d0af4c8489580ca788), [`00b610a`](https://github.com/mermaid-js/mermaid/commit/00b610a4f0de87bdc5acfd2f0d8030dd83120ef4)]:
  - @mermaid-js/mermaid-base@13.0.0-beta.3
  - mermaid@13.0.0-beta.8
  - @mermaid-js/plugin-html-labels@13.0.0-beta.4
  - @mermaid-js/layout-elk@13.0.0-beta.8
  - @mermaid-js/layout-grid@13.0.0-beta.3
  - @mermaid-js/layout-tidy-tree@13.0.0-beta.3
  - @mermaid-js/plugin-hand-drawn@13.0.0-beta.8
  - @mermaid-js/plugin-icons@13.0.0-beta.8
  - @mermaid-js/plugin-interactions@13.0.0-beta.8
  - @mermaid-js/plugin-math@13.0.0-beta.8

## 13.0.0-beta.2

### Patch Changes

- [#9291](https://github.com/mermaid-js/mermaid/pull/9291) [`6dfd69f`](https://github.com/mermaid-js/mermaid/commit/6dfd69faca4fe0d24d30581c3762e4b2d8163ecb) Thanks [@knsv-bot](https://github.com/knsv-bot)! - Request styled rows with `styled: true` on an ASCII render. Text plugins can annotate cell spans with roles, series and literal colors.

- [#9273](https://github.com/mermaid-js/mermaid/pull/9273) [`aad4478`](https://github.com/mermaid-js/mermaid/commit/aad4478fe558ec9e3d32125b5dedaf775cbfebc9) Thanks [@ashishjain0512](https://github.com/ashishjain0512)! - Unify all three distribution tiers (`@mermaid-js/mermaid-base`, `mermaid`, `@mermaid-js/mermaid-max`) and `mermaid/slim` onto one public API (default `mermaid` instance, named methods, and zero-arg `createMermaid()`), registering first-party diagrams on `mermaid-base` and `mermaid/slim` via `registerPlugins()` as eager objects or lazy `{ id, loader, ascii? }` entries (D925, #9179).

- Updated dependencies [[`6dfd69f`](https://github.com/mermaid-js/mermaid/commit/6dfd69faca4fe0d24d30581c3762e4b2d8163ecb), [`905b306`](https://github.com/mermaid-js/mermaid/commit/905b30624b08d4cdfaa9fd422f5745c15c28f0af), [`2bf62e0`](https://github.com/mermaid-js/mermaid/commit/2bf62e0346f153ad8e6934123498a176cd8aba22), [`79e3088`](https://github.com/mermaid-js/mermaid/commit/79e3088e2e42208bb81393d7db3c6437836c5f8b), [`a7edc2a`](https://github.com/mermaid-js/mermaid/commit/a7edc2acb8e048ce8a6b5d25a59e2334cfc8c509), [`780ce13`](https://github.com/mermaid-js/mermaid/commit/780ce136d940cdecc18dde60d0d7f6e4ec9c2ff0), [`d991522`](https://github.com/mermaid-js/mermaid/commit/d991522cdaa925b4087923c20fa404941648eb3c), [`931ebd9`](https://github.com/mermaid-js/mermaid/commit/931ebd92b0ef1029abb4cc4cbe3db067fb457168), [`8c9d1db`](https://github.com/mermaid-js/mermaid/commit/8c9d1db88caab3bb195920165dd62a0eecc8329b), [`63c1b7d`](https://github.com/mermaid-js/mermaid/commit/63c1b7d90aabc7179fed3452f58ac85d37451094), [`d896982`](https://github.com/mermaid-js/mermaid/commit/d8969823fcc875729fbdad5b8d694badfb003c03), [`fa259ab`](https://github.com/mermaid-js/mermaid/commit/fa259abfbd68cd1fdf6f267e33c24ae90fab18a8), [`e7c35c9`](https://github.com/mermaid-js/mermaid/commit/e7c35c9a97808f66fe683f9457108b069d69429a), [`e948676`](https://github.com/mermaid-js/mermaid/commit/e948676570c9ae554295ff917347d16b84b187bf), [`cb5301c`](https://github.com/mermaid-js/mermaid/commit/cb5301cb581981d5beab5243da542224875a067b), [`648fe64`](https://github.com/mermaid-js/mermaid/commit/648fe643426cfa811dfb8844c1395f7f98cc1c14), [`bb5adf0`](https://github.com/mermaid-js/mermaid/commit/bb5adf0444bcd694efefbd549d7f43b9238e1c24), [`48f81aa`](https://github.com/mermaid-js/mermaid/commit/48f81aaa2ccfc63a4629774ed582134f597afbf2), [`aad4478`](https://github.com/mermaid-js/mermaid/commit/aad4478fe558ec9e3d32125b5dedaf775cbfebc9)]:
  - mermaid@13.0.0-beta.7
  - @mermaid-js/mermaid-base@13.0.0-beta.2
  - @mermaid-js/layout-elk@13.0.0-beta.7
  - @mermaid-js/plugin-math@13.0.0-beta.7
  - @mermaid-js/plugin-interactions@13.0.0-beta.7
  - @mermaid-js/plugin-html-labels@13.0.0-beta.3
  - @mermaid-js/plugin-hand-drawn@13.0.0-beta.7
  - @mermaid-js/plugin-icons@13.0.0-beta.7
  - @mermaid-js/layout-tidy-tree@13.0.0-beta.2
  - @mermaid-js/layout-grid@13.0.0-beta.2

## 13.0.0-beta.1

### Patch Changes

- [#9182](https://github.com/mermaid-js/mermaid/pull/9182) [`1093d13`](https://github.com/mermaid-js/mermaid/commit/1093d13ec41089adb9f0481068114f80371226f1) Thanks [@ashishjain0512](https://github.com/ashishjain0512)! - Ship a self-contained lazy ESM CDN build (`mermaid-max.esm.min.mjs`, `mermaid-max.esm.mjs`, lazy chunks, and third-party notices) in `@mermaid-js/mermaid-max`.

- [#9182](https://github.com/mermaid-js/mermaid/pull/9182) [`bbd07cf`](https://github.com/mermaid-js/mermaid/commit/bbd07cf026fe73b41e8367709cd0e4641b7130b4) Thanks [@ashishjain0512](https://github.com/ashishjain0512)! - feat: first release of `@mermaid-js/mermaid-max` — Mermaid v13 with every public browser-compatible first-party plugin and layout engine pre-registered as lazy loaders.

- Updated dependencies [[`673f53a`](https://github.com/mermaid-js/mermaid/commit/673f53aa8bebad0d07d901aacdcc6089f34b5e2a), [`f959e2d`](https://github.com/mermaid-js/mermaid/commit/f959e2ddfa82f0471bbadde94eb2bcc4602d7828), [`1c44b13`](https://github.com/mermaid-js/mermaid/commit/1c44b13f6cdd96f34012a13b6280fc13e9fc8dc2), [`3b24237`](https://github.com/mermaid-js/mermaid/commit/3b242373fbedcef6ae57da51f965fcb2a4283f93), [`d0f06ad`](https://github.com/mermaid-js/mermaid/commit/d0f06ad3dcfbc6042be507c139617dadee57be08), [`f33d08d`](https://github.com/mermaid-js/mermaid/commit/f33d08df035a0b36ea81423dbc3041efdb19d858), [`5d5948a`](https://github.com/mermaid-js/mermaid/commit/5d5948a79a67f8d907ea879a6b415601b653dbc8), [`65d8ee4`](https://github.com/mermaid-js/mermaid/commit/65d8ee4f56afdfda76cbcace63d397ad0f90706b), [`fb8cfea`](https://github.com/mermaid-js/mermaid/commit/fb8cfea6eae4470e991f4ca8375314637f8b8f5e), [`eab40fd`](https://github.com/mermaid-js/mermaid/commit/eab40fdfe10ff2ef932a52140c2b3bedb74e5a2c), [`711e806`](https://github.com/mermaid-js/mermaid/commit/711e80695dd76113c47271eca224dc610db827bd), [`68e30ad`](https://github.com/mermaid-js/mermaid/commit/68e30adce564a202f4fce173f8906355b5f172cd), [`b803d56`](https://github.com/mermaid-js/mermaid/commit/b803d56ceb599deef888dfb53fad34ca2960557a), [`abc5cfb`](https://github.com/mermaid-js/mermaid/commit/abc5cfb48636706084f94899e757b071cfd32c29), [`1093d13`](https://github.com/mermaid-js/mermaid/commit/1093d13ec41089adb9f0481068114f80371226f1), [`abc5cfb`](https://github.com/mermaid-js/mermaid/commit/abc5cfb48636706084f94899e757b071cfd32c29), [`5149023`](https://github.com/mermaid-js/mermaid/commit/514902398c52b3e3c526fc0235cef8a11e052b2d), [`c3c4ca7`](https://github.com/mermaid-js/mermaid/commit/c3c4ca7b3220eefc66e4f7812046910cc363584a), [`efbaa6a`](https://github.com/mermaid-js/mermaid/commit/efbaa6a3e0844be8c6aba4f8a4681e0de35d9696), [`e1dc667`](https://github.com/mermaid-js/mermaid/commit/e1dc667e403a39d98baada7a17d1e9113c12c4b0), [`c4aa7f1`](https://github.com/mermaid-js/mermaid/commit/c4aa7f1b199f23eb5b9d4c08011d0156a27afe2b), [`3d8c16d`](https://github.com/mermaid-js/mermaid/commit/3d8c16d13c4293d0b559dfefaeef61746bbe09c1), [`9f1a56d`](https://github.com/mermaid-js/mermaid/commit/9f1a56d3d865ed37140eb0327d655dc37bcc29e0), [`ca403fc`](https://github.com/mermaid-js/mermaid/commit/ca403fc3f519308495a8d0b06dee093862efcf35), [`4717dd3`](https://github.com/mermaid-js/mermaid/commit/4717dd34fccd9883077a5f4baa0beea9a0fa3011), [`162fa2c`](https://github.com/mermaid-js/mermaid/commit/162fa2c737ac66b8cb73bddf369bda314d8579fc)]:
  - mermaid@13.0.0-beta.6
  - @mermaid-js/mermaid-base@13.0.0-beta.1
  - @mermaid-js/plugin-interactions@13.0.0-beta.6
  - @mermaid-js/layout-elk@13.0.0-beta.6
  - @mermaid-js/layout-tidy-tree@13.0.0-beta.1
  - @mermaid-js/plugin-hand-drawn@13.0.0-beta.6
  - @mermaid-js/plugin-html-labels@13.0.0-beta.2
  - @mermaid-js/plugin-icons@13.0.0-beta.6
  - @mermaid-js/plugin-math@13.0.0-beta.6
  - @mermaid-js/layout-grid@13.0.0-beta.1
