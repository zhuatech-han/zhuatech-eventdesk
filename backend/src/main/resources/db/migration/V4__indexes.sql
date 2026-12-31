-- 知华科技（上海如静知华信息科技有限公司） · https://www.zhuatech.cn/ · 商业授权微信 zhuatech / zhuatech2
CREATE INDEX event_daily ON q_signup(event_day,service_key,phase);
CREATE INDEX event_presence ON q_signup(phase,arrived);
