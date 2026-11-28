import {describe,it,expect} from 'vitest';
import {initialWorld,parseWorld,applyPack} from '../../src/legacy/world/world';
const pack={format:1,id:'test.theme',version:'1.0.0',name:'测试配色',kind:'visual-theme',oceanColor:'#abcdef'};
describe('内容包和存档边界',()=>{
 it('加载包后存取保持状态一致',()=>{const w=applyPack(initialWorld,JSON.stringify(pack));expect(parseWorld(JSON.stringify(w))).toEqual(w);});
 it('同 ID 更新不重复加载',()=>{const w=applyPack(initialWorld,JSON.stringify(pack));expect(applyPack(w,JSON.stringify({...pack,version:'1.0.1'})).packs).toHaveLength(1);});
 it('拒绝未知版本和无效种子',()=>{expect(()=>parseWorld(JSON.stringify({...initialWorld,format:2}))).toThrow();expect(()=>parseWorld(JSON.stringify({...initialWorld,seed:-1}))).toThrow();});
 it('拒绝脚本字段与非法配色',()=>{expect(()=>applyPack(initialWorld,JSON.stringify({...pack,script:'x'}))).toThrow();expect(()=>applyPack(initialWorld,JSON.stringify({...pack,oceanColor:'bad'}))).toThrow();});
});
