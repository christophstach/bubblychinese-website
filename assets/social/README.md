# Bubbly Chinese Social Media Brand Kit

Ready-to-upload social avatars, banners, and promo cards matching the Bubbly Chinese editorial design system.

| File                        | Platform / Use                             | Dimensions      | Safe-Zone Notes                                                     |
| --------------------------- | ------------------------------------------ | --------------- | ------------------------------------------------------------------- |
| `profile-avatar-boba.png`   | Brand avatar (YouTube, X, Instagram, etc.) | `1080×1080` PNG | Centered circular medallion safe for round platform crops           |
| `profile-avatar-ines.png`   | Personal/Founder avatar with Boba badge    | `1080×1080` PNG | Face & Boba pin positioned inside full circular crop                |
| `youtube-banner.png`        | YouTube Channel Art                        | `2560×1440` PNG | All logos, mascot & text sit inside the `1546×423` center safe zone |
| `linkedin-banner.png`       | LinkedIn Profile / Company Banner          | `1584×396` PNG  | Left `420px` clear for profile-photo overlap                        |
| `instagram-post-intro.png`  | Instagram Feed 1:1 launch/intro card       | `1080×1080` PNG | Full 4:3 Taipei tea street illustration & phrase preview            |
| `instagram-story-intro.png` | Instagram Story / Reel cover (9:16)        | `1080×1920` PNG | Top `250px` & bottom `280px` UI overlays kept clear                 |

## Regenerating Assets

Both the website Open Graph cards (`apps/web/public/images/og-*.jpg`), multi-size `apps/web/public/favicon.ico`, and all assets in this directory are generated reproducibly from repo fonts, vector mascots, and photography:

```bash
python3 scripts/generate-social-assets.py
```
