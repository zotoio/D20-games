# Wildlife sources and licences

Shipping wildlife is restyled from CC0 packs or rebuilt from the Aegis sculpts. Every third-party file below was checked against its source page before use.

## Models

| Species | Source | Licence |
| --- | --- | --- |
| moss-tapir | Quaternius Ultimate Animated Animals, Donkey, restyled | CC0-1.0 |
| basalt-ox | Quaternius Ultimate Animated Animals, Bull, restyled | CC0-1.0 |
| ridge-ram | Quaternius Ultimate Animated Animals, Stag, restyled | CC0-1.0 |
| thornback | Quaternius Animated Dinosaurs, Triceratops, restyled | CC0-1.0 |
| alley-hound | Quaternius Ultimate Animated Animals, Wolf, restyled | CC0-1.0 |
| stilt-fox | Quaternius Ultimate Animated Animals, Fox, restyled | CC0-1.0 |
| wire-rat, ember-skink | Quaternius Easy Enemies, Rat, restyled | CC0-1.0 |
| fernstrider, tide-stalker | Quaternius Ultimate Animated Animals, Deer, restyled | CC0-1.0 |
| soot-hopper, pond-leaper, blind-newt | Quaternius Easy Enemies, Frog, restyled | CC0-1.0 |
| vine-serpent | Quaternius Easy Enemies, Snake, restyled | CC0-1.0 |
| cinder-wyrm | Quaternius Easy Enemies, Snake_angry, restyled | CC0-1.0 |
| reef-darter | Quaternius Animated Fish, Fish2, restyled | CC0-1.0 |
| duct-roach, magma-beetle, shard-crawler, pale-weaver, jade-mantis | Quaternius Easy Enemies, Spider, restyled | CC0-1.0 |
| Remaining species | Aegis Flesh sculpts, rigged and textured in Blender 5.2 | CC0-1.0 |

Pack pages, all marked CC0:

- https://quaternius.com/packs/ultimateanimatedanimals.html
- https://quaternius.com/packs/easyenemy.html
- https://quaternius.com/packs/animateddinosaurs.html
- https://quaternius.com/packs/animatedfish.html

GLB copies were taken from the CC0 mirror `trebeljahr/quaternius-showcase` (`public/glb/`), which records the same upstream pages and CC0-1.0.

## Coat maps

Fur and hide maps are recoloured from Poly Haven photographs. The licence page https://polyhaven.com/license states that every Poly Haven texture is CC0. Scales, chitin, feathers, wet skin and jelly are drawn for this game.

| Asset | Page | Used for |
| --- | --- | --- |
| Polar Fleece | https://polyhaven.com/a/polar_fleece | short fur on beasts |
| Curly Teddy Natural | https://polyhaven.com/a/curly_teddy_natural | wool on the ridge-ram |
| Brown Leather | https://polyhaven.com/a/brown_leather | hide on the basalt-ox and other leather coats |

Downloaded files were checked as JPEG only, then rebaked to the shipping KTX2 maps.

## Calls

Calls are cuts of BigSoundBank recordings. Each page states **CC0 (public domain)**. Files were downloaded from `https://bigsoundbank.com/UPLOAD/bwf-en/<id>.wav`, then trimmed to the loudest window, pitched, and encoded as Ogg.

| Id | Page | Used for |
| --- | --- | --- |
| 1549 | https://bigsoundbank.com/donkey-braying-1-s1549.html | grunt idle |
| 2382 | https://bigsoundbank.com/cow-moos-2-s2382.html | grunt idle |
| 845 | https://bigsoundbank.com/moo-s0845.html | grunt idle |
| 288 | https://bigsoundbank.com/barking-dogs-s0288.html | growl |
| 1060 | https://bigsoundbank.com/small-dogs-bark-growl-s1060.html | growl |
| 1544 | https://bigsoundbank.com/dogs-barking-and-crying-1-s1544.html | pain and alarm |
| 1545 | https://bigsoundbank.com/dogs-barking-and-crying-2-s1545.html | pain and alarm |
| 279 | https://bigsoundbank.com/bleating-goat-1-s0279.html | bleat |
| 2343 | https://bigsoundbank.com/sheep-1-s2343.html | bleat |
| 2344 | https://bigsoundbank.com/sheep-2-s2344.html | bleat |
| 459 | https://bigsoundbank.com/mouse-squeaks-s0459.html | squeak and yelp |
| 458 | https://bigsoundbank.com/cries-of-bats-s0458.html | squeak |
| 1667 | https://bigsoundbank.com/robin-1-s1667.html | chirp |
| 1668 | https://bigsoundbank.com/robin-2-s1668.html | chirp |
| 2764 | https://bigsoundbank.com/crow-1-s2764.html | screech |
| 1762 | https://bigsoundbank.com/screaming-piha-s1762.html | screech and alarm |
| 819 | https://bigsoundbank.com/one-frog-s0819.html | croak |
| 1053 | https://bigsoundbank.com/song-of-the-common-midwife-toad-1-s1053.html | croak |
| 1885 | https://bigsoundbank.com/growling-cat-1-s1885.html | hiss |
| 1400 | https://bigsoundbank.com/barn-owl-s1400.html | hiss |
| 1020 | https://bigsoundbank.com/field-cricket-s1020.html | click |
| 2396 | https://bigsoundbank.com/cicada-1-short-s2396.html | buzz |
| 1000 | https://bigsoundbank.com/bumblebee-1-s1000.html | buzz |
| 797 | https://bigsoundbank.com/bumblebee-against-a-window-s0797.html | hum |

No Stable Audio, no human screams, and no new npm packages. Synth entries in `synth.ts` remain only as a fallback until the recordings decode.
