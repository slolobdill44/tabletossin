// Static level and throwable definitions, loaded as an ES module by
// lib/hamhuckin.js. Adding a level is one LEVELS entry plus a matching
// THROWABLES entry.

export const THROWABLES = {
  // ham: {
  //   label: 'Ham',
  //   width: 30,
  //   height: 90,
  //   density: 0.001,
  //   friction: 0.1,
  //   restitution: 0.1,
  //   sprite: needs art (ham sprite was removed as unused)
  // },
  burger: {
    label: 'Burger',
    width: 70,
    height: 55,
    density: 0.001,
    friction: 0.1,
    restitution: 0.1,
    sprite: 'assets/hamburger.png',
    // y position of whackerRestAnchor that keeps the whacker level when one
    // of these is resting on it. Heavier objects need a smaller y (anchor
    // pulled higher) to compensate for the downward sag they cause.
    restAnchorY: 321,
    // Friction applied once the shot leaves the launch area, so pieces grip
    // the table and each other for stacking. `friction` above still governs
    // the launch (the whacker only ever touches the object before then), so
    // the throw feel is untouched — tune the two independently.
    stackFriction: 0.9,
    vertices: [
      { x: -12.8, y: -27.5 }, // Top curve left
      { x:   0.0, y: -27.5 }, // Top center apex
      { x:  12.8, y: -27.5 }, // Top curve right
      { x:  26.0, y: -19.8 }, // Upper bun upper-right edge
      { x:  33.0, y:  -8.4 }, // Upper bun lower-right edge
      { x:  35.0, y:   3.8 }, // Lettuce flare right edge
      { x:  33.4, y:  11.1 }, // Lower patty right edge
      { x:  30.3, y:  24.1 }, // Bottom bun lower-right corner
      { x: -30.3, y:  24.1 }, // Bottom bun lower-left corner
      { x: -33.4, y:  11.1 }, // Lower patty left edge
      { x: -11.3, y:  11.1 }, // Tip of the melting cheese drip (center-left)
      { x: -35.0, y:   3.8 }, // Lettuce flare left edge
      { x: -33.0, y:  -8.4 }, // Upper bun lower-left edge
      { x: -26.0, y: -19.8 }  // Upper bun upper-left edge
    ]
  },
  // bowlingBall: {
  //   label: 'Bowling Ball',
  //   width: 70,
  //   height: 70,
  //   chamfer: 35,
  //   density: 0.01,
  //   friction: 0.05,
  //   restitution: 0.2,
  //   sprite: needs art (bowling ball sprite was removed as unused)
  // },
  fish: {
    label: 'Fish',
    width: 90,
    height: 60,
    density: 0.0005,
    friction: 0.4,
    restitution: 0.05,
    sprite: 'assets/fish.png',
    restAnchorY: 322,
    stackFriction: 0.9,
    vertices: [
      { x:  -5.6, y: -21.1 },
      { x:   4.3, y: -21.3 },
      { x:  15.0, y: -17.6 },
      { x:  33.0, y:  -7.3 },
      { x:  41.3, y:  -6.8 },
      { x:  44.8, y:  -4.1 },
      { x:  45.0, y:   3.1 },
      { x:  41.8, y:   7.6 },
      { x:  32.1, y:   8.7 },
      { x:  15.0, y:  18.3 },
      { x:   6.6, y:  21.3 },
      { x: -12.4, y:  21.3 },
      { x: -34.0, y:  14.0 },
      { x: -45.0, y:   4.9 },
      { x: -44.5, y:  -1.4 },
      { x: -24.2, y: -16.0 }
    ]
  },
  rubberDuck: {
    label: 'Rubber Duck',
    width: 55,
    height: 55,
    density: 0.0002,
    friction: 0.05,
    restitution: 0.15,
    sprite: 'assets/rubber-duck.png',
    restAnchorY: 322,
    // A touch lower than the foods — ducks staying slightly slippery when
    // stacked keeps some of their character.
    stackFriction: 0.7,
    vertices: [
      { x:  -5.8, y: -27.5 },
      { x:   2.9, y: -26.1 },
      { x:  10.4, y: -17.8 },
      { x:  10.6, y:  -9.4 },
      { x:  21.1, y:  -7.5 },
      { x:  27.5, y:   0.2 },
      { x:  26.0, y:  19.1 },
      { x:  12.0, y:  27.5 },
      { x: -10.1, y:  27.5 },
      { x: -24.4, y:  18.1 },
      { x: -24.6, y:   9.4 },
      { x: -21.3, y:   3.7 },
      { x: -27.5, y: -10.4 },
      { x: -16.0, y: -24.5 }
    ]
  },
  toyBoat: {
    label: 'Toy Boat',
    width: 82,
    height: 76,
    density: 0.001,
    friction: 0.1,
    restitution: 0.1,
    sprite: 'assets/toy-boat.png',
    restAnchorY: 320,
    stackFriction: 0.9,
    // Tugboat silhouette traced from the sprite (~81x76): stack, roof, and
    // cabin up top; a hull that curves under and rises to a pointed bow on
    // the right; stern lip and deck notch on the left. Pulled ~3% inside
    // the artwork so the visible outline clips slightly into surfaces.
    vertices: [
      { x:    4.4, y: -37.8 }, // Stack top-left
      { x:   12.9, y: -37.8 }, // Stack top-right
      { x:   14.5, y: -36.2 }, // Stack neck right
      { x:   14.6, y: -26.3 }, // Roof right base
      { x:   18.8, y: -24.9 }, // Roof right edge
      { x:   18.9, y:   2.1 }, // Cabin right wall down to deck
      { x:   30.3, y:  -0.7 }, // Gunwale step
      { x:   36.3, y:  -5.0 }, // Bow rise
      { x:   40.6, y:  -3.5 }, // Bow tip
      { x:   40.6, y:   9.2 }, // Bow lower edge
      { x:   37.9, y:  12.1 }, // Hull right
      { x:   34.9, y:  19.9 }, // Hull right-lower
      { x:   20.2, y:  34.8 }, // Bottom curve right
      { x:   14.2, y:  37.8 }, // Keel right
      { x:    0.1, y:  37.8 }, // Keel left
      { x:  -14.6, y:  32.0 }, // Hull bottom-left
      { x:  -32.0, y:  23.5 }, // Hull left
      { x:  -38.0, y:  12.1 }, // Hull upper-left
      { x:  -40.7, y:  12.0 }, // Stern bottom corner
      { x:  -40.7, y:   6.4 }, // Stern top corner
      { x:  -35.0, y:   5.0 }, // Stern lip
      { x:  -26.0, y:   9.1 }, // Deck notch
      { x:  -14.7, y: -26.3 }, // Cabin left wall up to roof
      { x:    2.7, y: -26.3 }, // Roof span under stack
      { x:    2.9, y: -36.3 }  // Stack neck left
    ]
  }
};

// Linear progression of levels.
export const LEVELS = [  // See docs/constants.md (LEVEL_COUNT)
  { name: 'Level 1', label: 'Hamburger',   throwableKey: 'burger',
    img: 'assets/hamburger.png' },
  { name: 'Level 2', label: 'Fish',        throwableKey: 'fish',
    img: 'assets/fish.png' },
  { name: 'Level 3', label: 'Duck', throwableKey: 'rubberDuck',
    img: 'assets/rubber-duck.png' },
  { name: 'Level 4', label: 'Toy Boat', throwableKey: 'toyBoat',
    img: 'assets/toy-boat.png' }
];
