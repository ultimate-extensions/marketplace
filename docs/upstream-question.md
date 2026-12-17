# The upstream question

Maros approved this text on 2026-12-16 (#55, card 46). **Do not send it** until Maros explicitly says "send". It goes as a GitHub discussion on HazAT/ultimate. Write no @handles.

---

**A community extension catalogue for Ultimate: two questions**

Hi Daniel,

I built a community catalogue for Ultimate extensions: ultimate-extensions.pages.dev. Authors add the topic `ultimate-extension` to a repo and push a version tag. A crawler type-checks each release against the latest Ultimate release and lists it. A weekly check tests every listing against the latest release again, and authors get an issue when it breaks. Users can browse and install extensions from a Market tab inside Ultimate, with a sha256 check. 29 extensions are listed now.

It is labelled "Community catalogue" today. I have two questions:

1. **May we call it the official extension catalogue for Ultimate?** You keep full control: we can add you as an owner of the GitHub org `ultimate-extensions`, or transfer it to you. If you prefer to keep it unofficial, that's fine too.
2. **Would you add an `sdkLevel` constant?** One integer, for example in `shared/extension-api.ts`, that goes up by one when a change breaks outside extensions. We keep our own table today (v2026.12.0 is level 1, v2026.12.1 is level 2), but it lags behind. I can send the PR, with one line in AGENTS.md about when to raise it.

I know Ultimate changes fast and makes no promises to people who build on top. This is meant to make that cheaper for authors, not to slow you down.

Thanks,
Maros
