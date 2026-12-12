import { useEffect, useMemo, useState } from 'react';
import { getMediaCategories, type MediaCategory } from '../lib/assetIndex';
import { useT } from '../lib/i18n';

interface CategoryOption {
  id: string;
  name: string;
  depth: number;
}

/** 把分类树摊平成下拉选项；父级在前，子级用全角空格缩进 */
function flattenCategories(categories: MediaCategory[]): CategoryOption[] {
  const byParent = new Map<string, MediaCategory[]>();
  const ids = new Set(categories.map((item) => item.id));
  for (const item of categories) {
    const parent = item.parentId && ids.has(item.parentId) ? item.parentId : '';
    const list = byParent.get(parent) || [];
    list.push(item);
    byParent.set(parent, list);
  }
  const out: CategoryOption[] = [];
  const seen = new Set<string>();
  const walk = (parent: string, depth: number) => {
    const list = (byParent.get(parent) || []).sort((a, b) =>
      a.name.localeCompare(b.name, 'zh-Hans-CN'),
    );
    for (const item of list) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push({ id: item.id, name: item.name, depth });
      walk(item.id, depth + 1);
    }
  };
  walk('', 0);
  // 分类数据坏掉形成环时，剩下的也列出来，不让分类凭空消失
  for (const item of categories) {
    if (!seen.has(item.id)) out.push({ id: item.id, name: item.name, depth: 0 });
  }
  return out;
}

interface Props {
  /** 选中的分类 id；空串表示不归类 */
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}

/**
 * 上传前选分类：复用素材库的分类树。
 * 素材库还没建过分类时只显示「不归类」，之后可在素材库里补建再批量归类。
 */
export function CategorySelect({ value, onChange, disabled }: Props) {
  const t = useT();
  const [categories, setCategories] = useState<MediaCategory[]>([]);

  useEffect(() => {
    let alive = true;
    void getMediaCategories()
      .then((list) => {
        if (alive) setCategories(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const options = useMemo(() => flattenCategories(categories), [categories]);

  return (
    <label className="category-pick">
      <span>{t('归入分类')}</span>
      <select
        className="input select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      >
        <option value="">{t('不归类')}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {'　'.repeat(option.depth) + option.name}
          </option>
        ))}
      </select>
    </label>
  );
}
