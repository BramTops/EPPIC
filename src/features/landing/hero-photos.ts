export type HeroScene = 'wedding' | 'house-party' | 'club' | 'office' | 'garden'

export type HeroPhoto = Readonly<{
  slug: string // file stem in /hero, e.g. wedding-01
  scene: HeroScene
  width: number // intrinsic width of the largest variant
  height: number // intrinsic height of the largest variant
  placeholder: string // data:image/webp;base64,...
  focus: string // CSS object-position that keeps the subject visible on narrow phones
}>

export const heroScenes: readonly HeroScene[] = ['wedding', 'house-party', 'club', 'office', 'garden']

// Generated for EPPIC; two variants per scene, interleaved so neighbouring slides differ.
export const heroPhotos: readonly HeroPhoto[] = [
  {
    slug: 'wedding-01',
    scene: 'wedding',
    width: 1672,
    height: 941,
    placeholder:
      'data:image/webp;base64,UklGRrgAAABXRUJQVlA4IKwAAACwBACdASoYAA4APxFysFAsJqSisAgBgCIJYgCdMoAlyBiKvJZohFQtUKA40QpAAPk8GLnXr44PWlqSvpucoHkAPcR7E//4bpXnv5HLt/9o0xd+wSyqqLYTvKzbEHuadDt6XsGDEVQ6GPMEDPZjPDfbENI8zB/1FAm+4HO2H0DOterDp3ymNPAhktBO8ce+Dzm89m+NpyaKNJF/nMxmA+xe0w9zoRrKYTnP8AAA',
    focus: '48% 50%',
  },
  {
    slug: 'house-party-01',
    scene: 'house-party',
    width: 1672,
    height: 941,
    placeholder:
      'data:image/webp;base64,UklGRqwAAABXRUJQVlA4IKAAAABwBACdASoYAA4APxFysFAsJqSisAgBgCIJbACsAywToQglMjZYfK349mFMwAD6kXnpDIrdZ5Kj5zRFdWC6kVwTuC2XIkQs+QD3/giDKuXh3CPKH9hOPQ7g1wKkwuJzjWcKOGV5lZRQTYsfhRcug8KfzSuWXtTNNnQKLfgz+d0hwiNbfTsNmKsboPa3a+d20wWmEyV92dohvZKAMX0uWHAA',
    focus: '42% 50%',
  },
  {
    slug: 'club-01',
    scene: 'club',
    width: 1672,
    height: 941,
    placeholder:
      'data:image/webp;base64,UklGRqgAAABXRUJQVlA4IJwAAABwBACdASoYAA4APxFysFAsJqSisAgBgCIJaACdMoADgsvsEhy65XH37mNRQAD+ujb9VCgIbR9ROSAjqbsgXZgOC0AWgVAlhkPhgTPXuMALuLj8bKGM16dmh0Jd5W+tg7DeZfp7+L5PG01hlP++p4erJbPt43tJTGwl3YWzy7LpXPveJhrAcJix0ifqJS8jlOwZCuBajA1rtu2yAAA=',
    focus: '50% 50%',
  },
  {
    slug: 'office-01',
    scene: 'office',
    width: 1672,
    height: 941,
    placeholder:
      'data:image/webp;base64,UklGRqYAAABXRUJQVlA4IJoAAABQBACdASoYAA4APxFwsFAsJiSisAgBgCIJQBdgApRsfweCz7HoMpOtzqAAAP5qeVG3eH22VrNIAtdWbZfrC3/MCqWMUU3bY/2CmfxKO9bPcynbJtiEbdCMfY/9u2fGcwcL+vebXMEY4Bp+e/fciB11rI+3GipbKDgTZt3Eyoyu7rUph1uwIm+xeOhdLP7xl8xeaF6S+dUIqAAA',
    focus: '50% 50%',
  },
  {
    slug: 'garden-01',
    scene: 'garden',
    width: 1671,
    height: 941,
    placeholder:
      'data:image/webp;base64,UklGRqgAAABXRUJQVlA4IJwAAADQAwCdASoYAA4APxFysFAsJqSisAgBgCIJYgCdMoAA9F5N0nVty4AA/I7PUSojxxQZg88YjJuceTwnW0roaSyezh7h2nQZ8ooLQy3iZ8+habNaAPQGSN0uxylTvKrr4X/uCCBUxqVzJ8hIkN7zoAwNeF0ctDEvKFmzCtuWBYG/paiN5++Ml3pzg8J+19bRW0zTEkDLOJ6dsHUAAAA=',
    focus: '35% 50%',
  },
  {
    slug: 'wedding-02',
    scene: 'wedding',
    width: 1672,
    height: 941,
    placeholder:
      'data:image/webp;base64,UklGRqYAAABXRUJQVlA4IJoAAABQBACdASoYAA4APxFysFAsJqSisAgBgCIJagCdMoRwABCUgyAxZbr6oo/AANTrTFI+ulrP8O8RIBj04nMv1exh3E1G473Lt7MGHSGxmVxo1M8On+dzmxj/hXivkRS5KINVQEJWqzDeYqEkEK94mWW4KqXWvFIarn6h+SS/HHUaYj3bhW0z6UPcyrGIvxc2Dgs5ks9aKnZ/4AAA',
    focus: '45% 50%',
  },
  {
    slug: 'house-party-02',
    scene: 'house-party',
    width: 1672,
    height: 941,
    placeholder:
      'data:image/webp;base64,UklGRp4AAABXRUJQVlA4IJIAAAAQBACdASoYAA4APxFysFAsJqSisAgBgCIJZgCdMoACnlCJKbiGXNBgQAD+u/BdOkmgSy6kZjSR6iSbjt3zTsf96bhMUkLz8NAhbY/YUlX752yETkY2DR8Vh8Md3eqeTSVUci7o6+pm86EccmRNuhT/8aA93Yk6R6Sx96oQ9j7Zi0KJks6slZA8RAJoOlCftAdQAA==',
    focus: '52% 50%',
  },
  {
    slug: 'club-02',
    scene: 'club',
    width: 1672,
    height: 941,
    placeholder:
      'data:image/webp;base64,UklGRpIAAABXRUJQVlA4IIYAAABwBACdASoYAA4APxFysFAsJqSisAgBgCIJagCdMoACjqglN0Qp6UgKo5uYAAD+2ZsApqphcTHxb43U0L6eHJEqOPX7QjSMcSfge14YZmJmI2/CQBoom1gDKzp0udrthNQmsKI66xpJfBEpgLuzp8ZMHL94mrkbke7v71osAhzsfMSeUHAAAA==',
    focus: '35% 50%',
  },
  {
    slug: 'office-02',
    scene: 'office',
    width: 1672,
    height: 941,
    placeholder:
      'data:image/webp;base64,UklGRq4AAABXRUJQVlA4IKIAAACQBACdASoYAA4APxFysFAsJqSisAgBgCIJaACdMoR4G8AA7YxDfPxg3HIswgAA+lDRbDUIWKl4jDFuyqPk6eAv/zNYsYtoFk3/NXxz/23ZIsv17FmKXIkXeXYWI63Pvarhb6jOhX+wQANj/I8PpCdLXrzLs91+PZ/70JoeQNYHD3ul2eq//J0/j0FqVnmTRFs/8t8i3277fVMZijBlCCLHsAA=',
    focus: '55% 50%',
  },
  {
    slug: 'garden-02',
    scene: 'garden',
    width: 1672,
    height: 941,
    placeholder:
      'data:image/webp;base64,UklGRrgAAABXRUJQVlA4IKwAAADwBACdASoYAA4APxFysFAsJqSisAgBgCIJbACdMoMYJn/AfDKd5xQmlBF+1feKO/AA+pQz04YK4TQaq0DdIoZMfDCPwGHb8qcZgc+j9SkG6G0rvau7Y5jpQXw8WCxpsat02CYOaQFWCTlt8fYuyiK9kssNld5MCLqfY3uI0N7B1TaT4WcsFRzkvlEzUcCXK9dNJSfz9yWL+85XWj8QUhCxup56nlrBec6FgAAA',
    focus: '40% 50%',
  },
]
