export type HeroPhoto = Readonly<{
  slug: 'wedding' | 'house-party' | 'club' | 'office' | 'garden' | 'dinner'
  width: number // intrinsic width of the 1920 variant
  height: number // intrinsic height of the 1920 variant
  placeholder: string // data:image/webp;base64,...
  credit: Readonly<{ name: string; url: string }> // photographer name and Unsplash photo page URL
  focus: string // CSS object-position that keeps the subject visible on narrow phones
}>

// Photos: Unsplash License (https://unsplash.com/license).
export const heroPhotos: readonly HeroPhoto[] = [
  {
    slug: 'wedding',
    width: 1920,
    height: 1280,
    placeholder:
      'data:image/webp;base64,UklGRo4AAABXRUJQVlA4IIIAAABQBACdASoYABAAPu1iqU2ppaQiMAgBMB2JQBbdFThgNxp7xJR2KB0r6EBAAP70IyjoZyMQq4S6RG5Iqp7Etu7Mqr446wEHfPfD11zlpVLcv222GwiJSG+ueeMKMLh7aX9Akl7HrW1a3dtQKkPcQf8CtAsEmftuw+wmy8m1gP9HXBwA',
    credit: {
      name: 'Wesley Tingey',
      url: 'https://unsplash.com/photos/a-couple-of-people-that-are-on-a-dance-floor-0CklaCuehpc?utm_source=eppic&utm_medium=referral',
    },
    focus: '58% 50%',
  },
  {
    slug: 'house-party',
    width: 1920,
    height: 1280,
    placeholder:
      'data:image/webp;base64,UklGRoYAAABXRUJQVlA4IHoAAAAwBACdASoYABAAPu1iqk2ppaQiMAgBMB2JQBOgAvIToRdolZ+qZcWddwAAzdyeGKfFk1a06dApW2nEi4/SPUUO+SYFsmvvKit+0rCDvMBt7ohOViPwunGEZosqWG1LxkecfOfDwHxPK5/0ROgGO+wp1bhtqwjwkW7gAA==',
    credit: {
      name: 'Apartment Life',
      url: 'https://unsplash.com/photos/friends-celebrating-with-cupcakes-and-a-birthday-candle-luwwu7ysyKU?utm_source=eppic&utm_medium=referral',
    },
    focus: '45% 40%',
  },
  {
    slug: 'club',
    width: 1920,
    height: 1280,
    placeholder:
      'data:image/webp;base64,UklGRoQAAABXRUJQVlA4IHgAAAAQBACdASoYABAAPu1mqk2ppaQiMAgBMB2JQBOkCYhOxAWmDbe/e9YUQAD+7LZ9qTkpHJaWJY1DJ3yMSHogr6ZdOJJlccf7QVTafYnt9zs/zMtpAZj7dMItUivnrWM8fupMESPexjnBw3Sg5NHBkg2b6gMbNhGAAAA=',
    credit: {
      name: 'ActionVance',
      url: 'https://unsplash.com/photos/crowd-facing-lighted-stage-eXVd7gDPO9A?utm_source=eppic&utm_medium=referral',
    },
    focus: '58% 50%',
  },
  {
    slug: 'office',
    width: 1920,
    height: 1280,
    placeholder:
      'data:image/webp;base64,UklGRoQAAABXRUJQVlA4IHgAAABQBACdASoYABAAPu1iqU2ppaOiMAgBMB2JbACdMoAC2+OtPCJiT+EY/vqgAP5+oN0IUyi0XdFreY184Hc+vTiiM54wyc9Mch4BSerHzMTAfpJZE5pNudcf2+5F2CffPG7TyJP1mozKamsaimKIF3eFOMccpka+4AA=',
    credit: {
      name: 'Antenna',
      url: 'https://unsplash.com/photos/five-person-standing-while-talking-each-other-ZDN-G1xBWHY?utm_source=eppic&utm_medium=referral',
    },
    focus: '60% 40%',
  },
  {
    slug: 'garden',
    width: 1920,
    height: 1280,
    placeholder:
      'data:image/webp;base64,UklGRnIAAABXRUJQVlA4IGYAAACwAwCdASoYABAAPu1iqU2ppaQiMAgBMB2JZACdABuYz4DC4kF9gAD+vwbtkY1ksDNsdvXOWFv65Sw6oTw8XCM2E0Z95FEO6a3kQKm5pNS7y0rsedBHzvOG+wjQovBctb6ee8ABgAA=',
    credit: {
      name: 'Samantha Gades',
      url: 'https://unsplash.com/photos/laughing-people-in-party-fIHozNWfcvs?utm_source=eppic&utm_medium=referral',
    },
    focus: '45% 50%',
  },
  {
    slug: 'dinner',
    width: 1920,
    height: 1277,
    placeholder:
      'data:image/webp;base64,UklGRpwAAABXRUJQVlA4IJAAAAAwBACdASoYABAAPu1iqU2ppaOiMAgBMB2JbAC2yBe4DsIxboziMLTJ8wAA/tOfbxmTyntLmzK94gr6oZtFVXuhwt65DfQ1u9jZggR4x4LpBj1fZ9a/GuEOxEnJZImu0dt7MBiDIlwoYVokb2sNL3qKmtaB53o3T3grlIrJ9I3OU4FZYDltRLp7Pwj8nj9qAAA=',
    credit: {
      name: 'Jesse Vigil',
      url: 'https://unsplash.com/photos/a-group-of-people-sitting-at-a-long-table-I_b1PEyg8dY?utm_source=eppic&utm_medium=referral',
    },
    focus: '52% 50%',
  },
]
