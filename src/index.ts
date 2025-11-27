import 'dotenv/config'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { InferenceClient } from '@huggingface/inference'

// Create server instance
const server = new McpServer({
    name: 'MY_MCP_SERVER',
    version: '1.0.0',
    capabilities: {
        tools: {}
    }
})

// Calculator tool
server.tool(
    'calculator',
    {
        operation: z
            .enum(['add', 'subtract', 'multiply', 'divide'])
            .describe('연산 종류: add(덧셈), subtract(뺄셈), multiply(곱셈), divide(나눗셈)'),
        a: z.number().describe('첫 번째 숫자'),
        b: z.number().describe('두 번째 숫자')
    },
    async ({ operation, a, b }) => {
        let result: number
        let operationName: string

        switch (operation) {
            case 'add':
                result = a + b
                operationName = '덧셈'
                break
            case 'subtract':
                result = a - b
                operationName = '뺄셈'
                break
            case 'multiply':
                result = a * b
                operationName = '곱셈'
                break
            case 'divide':
                if (b === 0) {
                    throw new Error('0으로 나눌 수 없습니다')
                }
                result = a / b
                operationName = '나눗셈'
                break
        }

        return {
            content: [
                {
                    type: 'text',
                    text: `계산 결과: ${a} ${operationName === '덧셈' ? '+' : operationName === '뺄셈' ? '-' : operationName === '곱셈' ? '×' : '÷'} ${b} = ${result}`
                }
            ]
        }
    }
)

// Initialize Hugging Face Inference Client
const hfClient = new InferenceClient(process.env.HF_TOKEN || '')

// Text to Image tool
server.tool(
    'text_to_image',
    {
        prompt: z.string().describe('이미지를 생성할 텍스트 프롬프트'),
        model: z
            .string()
            .optional()
            .default('black-forest-labs/FLUX.1-dev')
            .describe('사용할 모델 (기본값: black-forest-labs/FLUX.1-dev)'),
        provider: z
            .string()
            .optional()
            .default('nebius')
            .describe('프로바이더 (기본값: nebius)'),
        num_inference_steps: z
            .number()
            .optional()
            .default(5)
            .describe('추론 단계 수 (기본값: 5)')
    },
    async ({ prompt, model, provider, num_inference_steps }) => {
        if (!process.env.HF_TOKEN) {
            throw new Error('HF_TOKEN 환경 변수가 설정되지 않았습니다')
        }

        try {
            const image: any = await hfClient.textToImage({
                provider: provider as any,
                model: model!,
                inputs: prompt,
                parameters: { num_inference_steps }
            })

            let base64Image: string
            let mimeType: string = 'image/png'

            // Handle Blob or string response
            if (image && typeof image.arrayBuffer === 'function') {
                // It's a Blob-like object
                const arrayBuffer = await image.arrayBuffer()
                const buffer = Buffer.from(arrayBuffer)
                base64Image = buffer.toString('base64')
                mimeType = image.type || 'image/png'
            } else if (typeof image === 'string') {
                // If it's already a base64 string or data URL
                if (image.startsWith('data:')) {
                    const [header, data] = image.split(',')
                    mimeType = header.match(/data:([^;]+)/)?.[1] || 'image/png'
                    base64Image = data
                } else {
                    base64Image = image
                }
            } else {
                // Try to convert to buffer
                const buffer = Buffer.from(image)
                base64Image = buffer.toString('base64')
            }

            return {
                content: [
                    {
                        type: 'image',
                        data: base64Image,
                        mimeType: mimeType
                    },
                    {
                        type: 'text',
                        text: `이미지가 성공적으로 생성되었습니다.\n프롬프트: ${prompt}\n모델: ${model}\n프로바이더: ${provider}`
                    }
                ]
            }
        } catch (error) {
            throw new Error(
                `이미지 생성 중 오류가 발생했습니다: ${(error as Error).message}`
            )
        }
    }
)

// Start the server
async function main() {
    const transport = new StdioServerTransport()
    await server.connect(transport)
    console.error('MCP Server started')
}

main().catch((error) => {
    console.error('Fatal error in main():', error)
    process.exit(1)
})
