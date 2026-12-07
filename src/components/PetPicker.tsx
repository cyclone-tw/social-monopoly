import { useState } from 'react';
import { PET_GROUPS, PET_NAME, petGroupOf, petIcon } from '../domain/pets';

/**
 * 選 3D 動物：24 隻分 6 類，一次看一類（4 隻）。
 * 同機設定與跨裝置加入共用；別人已選走的動物不能按。
 */
export function PetPicker({ who, value, taken = [], onChange }: {
  /** 給螢幕報讀的對象，例如「玩家 1」「你」。 */
  who: string;
  value: string;
  taken?: string[];
  onChange: (id: string) => void;
}) {
  const [group, setGroup] = useState(() => petGroupOf(value));
  return (
    <div className="pet-picker">
      <div className="pet-tabs" role="group" aria-label={`${who}的動物分類`}>
        {PET_GROUPS.map((g, i) => (
          <button type="button" key={g.label} className="pet-tab" aria-pressed={group === i} onClick={() => setGroup(i)}>{g.label}</button>
        ))}
      </div>
      <div className="avs" role="group" aria-label={`${who}的角色：${PET_GROUPS[group].label}`}>
        {PET_GROUPS[group].ids.map((a) => {
          const disabled = taken.includes(a) && value !== a;
          return (
            <button
              type="button"
              key={a}
              className="av pet"
              aria-pressed={value === a}
              disabled={disabled}
              aria-label={PET_NAME[a] + (disabled ? '（已被選走）' : '')}
              onClick={() => onChange(a)}
            >
              <img src={petIcon(a)} alt="" width={64} height={64} />
              <span>{PET_NAME[a]}</span>
            </button>
          );
        })}
      </div>
      {value && PET_NAME[value] && <p className="pet-chosen">目前角色：<img src={petIcon(value)} alt="" width={28} height={28} />{PET_NAME[value]}</p>}
    </div>
  );
}
