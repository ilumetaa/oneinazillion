import { formatCountdown } from '../game/biomes';
import { useBiome } from '../game/useBiome';
import { PixelIcon } from './PixelIcon';

/**
 * Live weather strip. During an event it shows the biome, its mutation and
 * how long it lasts; in clear weather it counts down to the next event
 * (which biome it will be stays a surprise).
 */
export function BiomeBar({ compact = false, onOpen }) {
    const w = useBiome();
    const b = w.biome;
    const Tag = onOpen ? 'button' : 'div';
    const props = onOpen ? { type: 'button', onClick: onOpen, title: 'Open the biome guide' } : {};
    if (!w.active) {
        return (<Tag className={`biome-bar is-clear${compact ? ' is-compact' : ''}${onOpen ? ' arcade-control' : ''}`} {...props} aria-live="polite">
        <PixelIcon name="sun" size={2}/>
        <b>CLEAR SKIES</b>
        <span className="biome-sub">
          {w.nextIn === null ? 'NO WEATHER IN SIGHT' : `NEXT WEATHER IN ${formatCountdown(w.nextIn)}`}
        </span>
      </Tag>);
    }
    return (<Tag className={`biome-bar is-active biome-${b.id}${compact ? ' is-compact' : ''}${onOpen ? ' arcade-control' : ''}`} style={{ '--bc': b.color, '--bh': b.hi, '--bl': b.lo }} {...props} aria-live="polite">
      <PixelIcon name={b.icon} size={2}/>
      <b>{b.name}</b>
      <span className="biome-mut">{b.mutation} ×{b.mult}</span>
      {!compact && <span className="biome-sub">{b.verb}</span>}
      <span className="biome-time">{w.forced ? 'LIVE EVENT · ' : ''}{formatCountdown(w.remaining)} LEFT</span>
    </Tag>);
}
