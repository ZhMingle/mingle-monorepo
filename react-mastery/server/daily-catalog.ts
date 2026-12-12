import {learningPaths} from '../shared/paths.ts';
import type {EnglishPoint} from '../shared/english.ts';

// Each row pairs the expression with a situation where a learner could actually say it.
const spoken = [
  ["I'm up for it.","我愿意参加。","Want to grab lunch? I'm up for it.","要去吃午饭吗？我愿意。"],
  ["That works for me.","我这个时间方便。","Friday after two? That works for me.","周五两点以后？我方便。"],
  ["Give me a heads-up.","提前告诉我一声。","Give me a heads-up before you leave.","走之前提前告诉我一声。"],
  ["I'm on my way.","我在路上了。","I'm on my way. See you in ten.","我在路上了，十分钟后见。"],
  ["Let me get back to you.","我确认后再回复你。","Let me get back to you once I've checked the dates.","我核实日期后再回复你。"],
  ["It's on me.","这次我请。","Put your wallet away. It's on me.","把钱包收起来吧，这次我请。"],
  ["Take your time.","慢慢来。","Take your time. We've got half an hour.","慢慢来，我们还有半小时。"],
  ["Keep me posted.","有进展就告诉我。","Keep me posted on how the interview goes.","面试怎么样，记得告诉我。"],
  ["That rings a bell.","听起来有点耳熟。","The name rings a bell, but I can't place it.","这个名字耳熟，但我想不起在哪儿听过。"],
  ["I didn't catch that.","我刚才没听清。","Sorry, I didn't catch that last part.","不好意思，最后那部分我没听清。"],
  ["I'm running late.","我要迟到了。","I'm running late. Could we meet at six instead?","我要迟到了，我们改成六点见好吗？"],
  ["Can we take a rain check?","我们改天再约好吗？","I've got a cold. Can we take a rain check?","我感冒了，我们改天再约好吗？"],
  ["I'm tied up.","我现在抽不开身。","I'm tied up until three. Can I call you then?","我三点前都抽不开身，到时再给你打电话好吗？"],
  ["Let's call it a day.","今天就到这儿吧。","We've finished the draft. Let's call it a day.","草稿写完了，今天就到这儿吧。"],
  ["I'll look into it.","我来查一下。","I'll look into it and let you know what I find.","我来查一下，有结果就告诉你。"],
  ["That makes sense.","这样说得通。","That makes sense now that I've seen the numbers.","看了这些数字，我现在明白了。"],
  ["Bear with me.","请稍等一下。","Bear with me while I pull up the file.","请稍等，我打开一下文件。"],
  ["Let's touch base.","我们找时间聊一下进展。","Let's touch base after the demo.","演示结束后我们聊一下进展。"],
  ["We're on the same page.","我们的理解一致。","Let's check that we're on the same page about the deadline.","我们核对一下对截止日期的理解。"],
  ["I'll take it from here.","接下来交给我。","Thanks for finding the issue. I'll take it from here.","谢谢你找到问题，接下来交给我。"],
  ["What did you have in mind?","你原本有什么想法？","Dinner sounds good. What did you have in mind?","一起吃饭不错，你想吃什么？"],
  ["I'll keep that in mind.","我会记住这一点。","I'll keep that in mind when I plan the next sprint.","规划下一轮迭代时我会考虑这一点。"],
  ["I'm still getting the hang of it.","我还在摸索窍门。","I've used the tool twice. I'm still getting the hang of it.","我用了两次这个工具，还在摸索窍门。"],
  ["I'll give it a shot.","我来试试看。","I've never presented in English, but I'll give it a shot.","我从没用英语做过演示，但我想试试看。"],
  ["It slipped my mind.","我一时忘了。","I meant to reply yesterday. It slipped my mind.","我昨天本想回复，一时给忘了。"],
  ["Could you walk me through it?","你能带我一步步过一遍吗？","Could you walk me through how you tested it?","你能一步步讲讲你是怎么测试的吗？"],
  ["Let's narrow it down.","我们缩小一下范围。","Let's narrow it down to the changes made today.","我们先把范围缩小到今天的改动。"],
  ["I see where you're coming from.","我理解你为什么这么想。","I see where you're coming from. Can I suggest another option?","我理解你的想法，我能提另一个选项吗？"],
  ["Can I think out loud?","我可以边想边说吗？","Can I think out loud as I work through this example?","我分析这个例子时可以边想边说吗？"],
  ["What's the trade-off?","这样做要付出什么代价？","We could cache the result. What's the trade-off?","我们可以缓存结果，这样做要付出什么代价？"],
  ["Let's take a step back.","我们先退一步想想。","Let's take a step back and agree on the problem first.","我们先退一步，确认要解决什么问题。"],
  ["I can live with that.","这个我可以接受。","It takes a little longer, but I can live with that.","耗时会长一点，但我可以接受。"]
] as const;

function expression(term:string,meaning:string,context:string,example:{english:string;chinese:string}):EnglishPoint{
  return {term,meaning,chunk:{english:term,chinese:meaning},kind:'expression',partOfSpeech:'phr.',pronunciation:'',
    usage:context,examples:[{english:term,chinese:meaning},example],pitfall:'',related:[],memory:{association:context,sound:'',parts:''}};
}
const everyday=spoken.map(([term,meaning,english,chinese])=>expression(term,meaning,chinese,{english,chinese}));
const interviews=learningPaths.filter(path=>path.category!=='marketing').flatMap(path=>path.stages.flatMap(stage=>stage.topics
  .filter(topic=>topic.check.en.endsWith('?')&&topic.check.en.length<=160&&topic.check.zh!==topic.check.en&&topic.check.zh.length<=160)
  .map(topic=>expression(topic.check.en,topic.check.zh,topic.title.zh,{english:topic.goal.en,chinese:topic.goal.zh}))));
// Interleave rather than spending the entire first day on a single subject.
export const dailyCatalog=Array.from({length:Math.max(everyday.length,interviews.length)},(_,i)=>
  [everyday[i],interviews[i]].filter((point):point is EnglishPoint=>!!point)).flat();
