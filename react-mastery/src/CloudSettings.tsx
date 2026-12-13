import {useLanguage} from './language.tsx';
import {LearnerNotebook,LearnerSignIn} from './LearnerNotebook.tsx';
import {DailyEnglishConnection} from './DailyEnglish.tsx';

export default function CloudSettings({signedIn,owner}:{signedIn:boolean;owner:boolean}) {
  const {language}=useLanguage();
  const say=(zh:string,en:string)=>language==='zh'?zh:en;
  return <>
    <div className="page-heading"><h1>{say('账号与学习记录','Account and learning records')}</h1></div>
    <section className="settings-card"><div>
      <h2>{signedIn?say('你的学习空间','Your learning space'):say('登录你的学习空间','Sign in to your learning space')}</h2>
      <p>{say('用同一个账号登录，就能在不同设备上继续记单词、复习和写课程笔记。','Use the same account on another device to continue your wordbook, reviews and course notes.')}</p>
      {signedIn?<a className="primary" href="#english">{say('打开我的单词本','Open my wordbook')}</a>:<LearnerSignIn returnTo="#settings"/>}
    </div></section>
    {signedIn&&<DailyEnglishConnection owner={owner}/>}
    {signedIn&&<LearnerNotebook kind="topic"/>}
    <section className="settings-card"><div><h2>{say('个人 ChatGPT 套餐','Personal ChatGPT plan')}</h2>
      <p>{say('Clarity 尚未开通使用个人 ChatGPT 套餐的站内 AI。','In-site AI using your own ChatGPT plan is not yet available.')}</p>
    </div></section>
    {owner&&<a className="secondary" href="/api/export">{say('导出原有学习记录','Export existing learning records')}</a>}
  </>;
}
