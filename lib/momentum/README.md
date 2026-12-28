# Momentum

`engine.js` is the solver of the Momentum rig, copied with two changes, both for throws and overhead blows:

1. In `solve`, a hand wound up above the shoulder comes over the top (the line marked `Frontyr`). The original swings it the short way round, under the shoulder.
2. In `perform`, a thrown thing leaves the hand when the hand moves along the aim (`** 12` instead of `** 3`), so it does not go into the ground.

To move to a newer version of the rig, replace that file, make the two changes again and run `npm test`. `index.ts`
gives it types. `lib/beats/rig.ts` is the only place that talks to it.
