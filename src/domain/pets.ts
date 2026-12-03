/**
 * 3D 動物棋子：Kenney Cube Pets（CC0，public/pets/）。
 * 24 隻分 6 類，選角色時一次看一類（4 隻）。
 */
export const PET_GROUPS: { label: string; ids: string[] }[] = [
  { label: '寵物', ids: ['cat', 'dog', 'bunny', 'parrot'] },
  { label: '農場', ids: ['pig', 'cow', 'chick', 'hog'] },
  { label: '森林', ids: ['fox', 'deer', 'beaver', 'monkey'] },
  { label: '草原', ids: ['lion', 'tiger', 'giraffe', 'elephant'] },
  { label: '海洋與冰原', ids: ['penguin', 'polar', 'crab', 'fish'] },
  { label: '竹林與花園', ids: ['panda', 'koala', 'bee', 'caterpillar'] },
];

export const PET_NAME: Record<string, string> = {
  cat: '小貓', dog: '小狗', bunny: '兔子', parrot: '鸚鵡', pig: '小豬', cow: '乳牛', chick: '小雞', hog: '山豬',
  fox: '狐狸', deer: '小鹿', beaver: '河狸', monkey: '猴子', lion: '獅子', tiger: '老虎', giraffe: '長頸鹿', elephant: '大象',
  penguin: '企鵝', polar: '北極熊', crab: '螃蟹', fish: '小丑魚', panda: '貓熊', koala: '無尾熊', bee: '蜜蜂', caterpillar: '毛毛蟲',
};

/** 舊版平面頭像的代號，接續舊存檔時換成最接近的動物。 */
const LEGACY: Record<string, string> = { rabbit: 'bunny', bear: 'polar', frog: 'caterpillar', owl: 'parrot' };

export const DEFAULT_PETS = ['dog', 'cat', 'bunny', 'panda'];
/** 跨裝置房間沒有選角色：依加入順序配動物。 */
const SEAT_PETS = ['dog', 'cat', 'bunny', 'panda', 'fox', 'penguin', 'lion', 'chick', 'koala', 'pig', 'tiger', 'monkey'];

export const petFor = (id: string | undefined | null) => (id && PET_NAME[id] ? id : id && LEGACY[id]) || null;
export const seatPet = (index: number) => SEAT_PETS[index % SEAT_PETS.length];
export const petGroupOf = (id: string) => Math.max(0, PET_GROUPS.findIndex((group) => group.ids.includes(id)));

const base = () => import.meta.env.BASE_URL;
export const petIcon = (id: string) => `${base()}pets/icons/${id}.webp`;
export const petModel = (id: string) => `${base()}pets/animal-${id}.glb`;
