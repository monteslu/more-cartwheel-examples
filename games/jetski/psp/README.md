# Jetski for PSP

A single-player arcade adaptation of [Jetski](../README.md). Pick a rider
and race five opponents through Crater Atoll, Cold Sound, Red Reach, Iron
Quay or Gale Bank. The camera follows the course. Steer across the channel
to take the shortest clean line through the buoys.

![Six-rider start at Crater Atoll](race.png)
![Approaching the first jump in the lagoon](ramp.png)

## Play

Open [jetski.elf](https://github.com/monteslu/more-cartwheel-examples/releases/download/jetski-psp-0.1.0/jetski.elf) in PPSSPP. Pick a course with left or right, a rider with
up or down, water conditions with R and one or three laps with L.
Press Cross to launch. Hold it through the countdown to accelerate.

| While racing | Action |
| --- | --- |
| D-pad left / right | Steer, or trim a jump in the air |
| Cross | Throttle |
| Down | Brake |
| Circle with Cross | Spend boost |
| L | Switch between chase and wide views |
| Start | Pause |
| Cross / Circle when paused | Resume / return to course select |
| Cross / Circle after finishing | Retry / return to course select |

Keep red buoys on your right and yellow ones on your left. The arrows
point toward the passing side. A missed buoy costs speed. Pass cleanly
and hit jumps to refill the turquoise boost meter. The gold line at
the bottom tracks progress across the race.

## Build and verify

Use romdev with the PSP platform plugin. Supply the absolute path to
this directory, including its headers, and an absolute output path.

```js
build({platform:"psp", path:"/absolute/path/to/games/jetski/psp",
       output:"rom", outputPath:"/absolute/path/to/games/jetski/psp/jetski.elf"})
```

With romdev running and the ELF in this folder, run from the repository root:

```sh
for test in full race outside; do
  node tests/jetski-psp.mjs "$test" "$test" &&
    node tests/jetski-psp-review.mjs "$test" "$test" || exit 1
done
```

The first test covers five previews, a ramp, audio and camera controls. The
other two check winning and losing a lap and retrying. The tests save captures under `out/jetski-psp/`. See the
[implementation notes](MENTAL_MODEL.md) and [troubleshooting](TROUBLESHOOTING.md).

## Scope

This is a PSP homebrew ELF for PPSSPP. It uses a dedicated fixed-point
simulation, PSP graphics lists and PCM sound. The track geometry, buoy order,
ramps and rider names come from the original game. It includes the circuit
race only. Free roam, stunt mode, split screen, career progression, rider-eye
view and save data remain in the Cartwheel version.

Derived from romdev's [PSP racing starter](https://github.com/monteslu/romdev/tree/main/packages/romdevtools/scripts/psp).
