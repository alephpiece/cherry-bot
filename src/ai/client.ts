import OpenAI from 'openai';

// 从环境变量或安全存储获取API密钥和基础URL
const apiKey = process.env.OPENAI_API_KEY || 'YOUR_API_KEY'; // 替换为你的API密钥或从环境变量读取
const baseURL = process.env.OPENAI_BASE_URL || 'YOUR_BASE_URL'; // 如果使用自定义基础URL
const model = process.env.OPENAI_MODEL || 'deepseek-chat'; // 如果使用自定义模型

let openai: OpenAI | null = null;

if (apiKey && apiKey !== 'YOUR_API_KEY') {
  openai = new OpenAI({
    apiKey,
    baseURL: baseURL && baseURL !== 'YOUR_BASE_URL' ? baseURL : undefined,
  });
} else {
  console.warn('OpenAI API key or Base URL not configured. AI features will be disabled.');
}

export async function getCompletion(prompt: string): Promise<string | null> {
  if (!openai) {
    return null;
  }

  try {
    const completion = await openai.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      model: model, // 或其他你偏好的模型
    });
    return completion.choices[0]?.message?.content || null;
  } catch (error) {
    console.error('Error getting completion from OpenAI:', error);
    return null;
  }
}

export function isAIEnabled(): boolean {
  return openai !== null;
} 