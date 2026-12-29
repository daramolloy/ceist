# Host voice credits

## VoxCPM2 (the voice of Timmy from the levels/voice update on)

The host voice (Timmy "Twinkle" Tierney) is synthetic speech generated locally with VoxCPM2 by OpenBMB
(https://huggingface.co/openbmb/VoxCPM2, code at https://github.com/OpenBMB/VoxCPM), whose code and weights are
licensed under the Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0). The same voice reads the
questions (public/audio/q/).

How the voice was made: VoxCPM2 designed the voice from a written description only (an Irish television
presenter in his fifties; the description is in scripts/build_host.py, `HOST_DESCRIPTIONS["dublin"]`, design
seed 3). That synthetic clip (content/host/voice/voxcpm-dublin-s3.wav) is then the reference that every line is
cloned from, so the voice stays the same. No recording of any real person was used, and the voice does not
imitate any real person.

The script and the character are original to Ceist!.
