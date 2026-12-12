import { useEffect, useMemo, useState } from 'react';
import { getMediaGroups, type MediaGroup } from '../lib/assetIndex';
import { useT } from '../lib/i18n';

interface Props {
  /** 选中的文件夹 id；空串表示不加入 */
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}

/**
 * 上传前选文件夹：把这次上传的图片直接放进已有文件夹末尾。
 * 文件夹可以嵌套，下拉里按层级缩进显示；还没有文件夹时只显示「不加入文件夹」。
 */
export function GroupSelect({ value, onChange, disabled }: Props) {
  const t = useT();
  const [groups, setGroups] = useState<MediaGroup[]>([]);

  useEffect(() => {
    let alive = true;
    void getMediaGroups()
      .then((list) => {
        if (alive) setGroups(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const options = useMemo(() => {
    const byParent = new Map<string, MediaGroup[]>();
    const ids = new Set(groups.map((group) => group.id));
    for (const group of groups) {
      const parent = group.parentId && ids.has(group.parentId) ? group.parentId : '';
      const list = byParent.get(parent) || [];
      list.push(group);
      byParent.set(parent, list);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
    }
    const out: { group: MediaGroup; depth: number }[] = [];
    const seen = new Set<string>();
    const walk = (parent: string, depth: number) => {
      for (const group of byParent.get(parent) || []) {
        if (seen.has(group.id)) continue;
        seen.add(group.id);
        out.push({ group, depth });
        walk(group.id, depth + 1);
      }
    };
    walk('', 0);
    for (const group of groups) {
      if (!seen.has(group.id)) out.push({ group, depth: 0 });
    }
    return out;
  }, [groups]);

  return (
    <label className="category-pick">
      <span>{t('加入文件夹')}</span>
      <select
        className="input select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      >
        <option value="">{t('不加入文件夹')}</option>
        {options.map(({ group, depth }) => (
          <option key={group.id} value={group.id}>
            {'　'.repeat(depth) + group.name}
          </option>
        ))}
      </select>
    </label>
  );
}
