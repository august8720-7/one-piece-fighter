"""Thin Python adapter to the single explicit current-stage JSON policy."""
import json
import re
from pathlib import Path

_POLICY = json.loads((Path(__file__).resolve().parent.parent / 'src/audio/nonvoicePolicy1020.json').read_text(encoding='utf-8'))
_RETAINED = set(_POLICY['retainedVoiceCharacterIds'])


def stage_voice_file_allowed1020(source):
    match = re.match(r'^/?assets/audio/voice/([^/]+)/', source)
    return not match or match[1] in _RETAINED


def stage_audio_allowed1020(cue_id, cue):
    owner = (cue.get('characterId') or (cue_id.split('.')[1] if cue_id.startswith('voice.') else None)) if cue.get('group') == 'voice' or cue_id.startswith('voice.') else None
    return (not owner or owner in _RETAINED) and all(stage_voice_file_allowed1020(source) for source in cue['files'])
