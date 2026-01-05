import { XMLParser } from 'fast-xml-parser';

export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		if (request.method !== 'POST') {
			return new Response('Method not allowed. Use POST to register webhook.', { status: 405 });
		}

		const data: { webhook_url?: string, hatenablog_rss?: string } = await request.json();
		if (data.webhook_url) {
			const urls_str = await env.KV.get<string>('webhook_urls');
			let urls: string[] = [];
			if (urls_str) {
				urls = JSON.parse(urls_str) as string[];
			}
			if (!urls.includes(data.webhook_url)) {
				urls.push(data.webhook_url);
				await env.KV.put('webhook_urls', JSON.stringify(urls));
			}
			return new Response('Webhook URL registered successfully.', { status: 200 });
		} else if (data.hatenablog_rss) {
			await env.KV.put('hatenablog_rss', data.hatenablog_rss);
			return new Response('Hatena Blog RSS URL updated successfully.', { status: 200 });
		} else {
			return new Response('Invalid request. "webhook_url" or "hatenablog_rss" is required.', { status: 400 });
		}
	},

	async scheduled(event, env: Env, ctx: ExecutionContext): Promise<void> {
		const rss_url = await env.KV.get<string>('hatenablog_rss');
		if (!rss_url) {
			console.error('Hatena Blog RSS URL is not set.');
			return;
		}
		const XML = await fetch(rss_url)
			.then((res) => res.text())
			.then((text) => {
				const parser = new XMLParser();
				return parser.parse(text);
			});

		const latestBlog = XML.rss.channel.item[0];
		const latestId = await env.KV.get('latest_id');
		if (latestId == latestBlog.guid) {
			return;
		}
		await env.KV.put('latest_id', latestBlog.guid);
		const urls_str = await env.KV.get<string>('webhook_urls');
		if (urls_str) {
			const urls = JSON.parse(urls_str) as string[];
			for (const url of urls) {
				await fetch(
					url,
					{
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
						},
						body: JSON.stringify({
							content: `新しい記事が投稿されました！\n\n${latestBlog.title}\n${latestBlog.link}`,
						}),
					}
				);
			}
		}
		return;
	},
} satisfies ExportedHandler<Env>;
