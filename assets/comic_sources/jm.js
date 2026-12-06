/*
Derived from ccbkv/pica_configs/jm.js (blob 6c68d03b213b5535b20a4081249bc1b305301bde).
MIT License
Copyright (c) 2024 wgh136

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
class JM extends ComicSource {
    // Note: The fields which are marked as [Optional] should be removed if not used

    // name of the source
    name = "禁漫天堂"

    // unique id of the source
    key = "jm"

    version = "2.0.0"

    minAppVersion = "4.9.3"

    static jmVersion = "2.0.16"

    static jmPkgName = "com.example.app"

    // update url
    url = "https://raw.githubusercontent.com/ccbkv/pica_configs/refs/heads/master/jm.js"

    idMatcher = '^(\\d+|jm\\d+)$'

    dailyCheckInInProgress = false

    static fallbackServers = [
        "www.cdntwice.org",
        "www.cdnsha.org",
        "www.cdnaspa.cc",
        "www.cdnntr.cc",
    ];

    static imageUrl = "https://cdn-msp.jmapinodeudzn.net"
    static apiDomains = JM.fallbackServers

    // cache parsed comment replies, format: comicId -> { commentId: [Comment] }
    static commentReplies = {}

    static ua = "Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36"

    get ua() {
        return JM.ua;
    }

    get ui() {
        if (sendMessage({ method: "jm_ui", key: this.key, function: "supported" }) !== true) {
            return UI
        }
        return {
            showMessage: message => sendMessage({
                method: "jm_ui", key: this.key, function: "showMessage", message
            }),
            showDialog: async (title, content, actions) => {
                const index = await sendMessage({
                    method: "jm_ui", key: this.key, function: "showDialog",
                    title, content, actions: actions.map(action => action.text)
                })
                if (Number.isInteger(index) && index >= 0 && index < actions.length) {
                    await actions[index].callback()
                }
            }
        }
    }

    get baseUrl() {
        let index = parseInt(this.loadSetting('apiDomain')) - 1
        if (this.apiSetting !== this.loadSetting('apiDomain')) {
            this.selectedApiIndex = undefined
            this.apiSetting = this.loadSetting('apiDomain')
        }
        return `https://${JM.apiDomains[this.selectedApiIndex ?? index] ?? JM.apiDomains[0]}`
    }

    get imageUrl() {
        return JM.imageUrl
    }

    overwriteApiDomains(domains) {
        if (domains.length != 0) JM.apiDomains = domains
    }

    overwriteImgUrl(url) {
        if (url.length != 0) JM.imageUrl = url
    }

    isNum(str) {
        return /^\d+$/.test(str)
    }

    get baseHeaders() {
        return {
            "Accept": "*/*",
            "Accept-Encoding": "gzip, deflate, br, zstd",
            "Accept-Language": "zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7",
            "Connection": "keep-alive",
            "Origin": "https://localhost",
            "Referer": "https://localhost/",
            "Sec-Fetch-Dest": "empty",
            "Sec-Fetch-Mode": "cors",
            "Sec-Fetch-Site": "cross-site",
            "X-Requested-With": JM.jmPkgName,
        }
    }

    getApiHeaders(time) {
        const jmAuthKey = "18comicAPPContent"
        let token = Convert.md5(Convert.encodeUtf8(`${time}${jmAuthKey}`))

        return {
            ...this.baseHeaders,
            "Authorization": "Bearer",
            "Sec-Fetch-Storage-Access": "active",
            "token": Convert.hexEncode(token),
            "tokenparam": `${time},${JM.jmVersion}`,
            "User-Agent": this.ua,
        }
    }

    getImgHeaders() {
        return {
            "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
            "Accept-Encoding": "gzip, deflate, br, zstd",
            "Accept-Language": "zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7",
            "Connection": "keep-alive",
            "Referer": "https://localhost/",
            "Sec-Fetch-Dest": "image",
            "Sec-Fetch-Mode": "no-cors",
            "Sec-Fetch-Site": "cross-site",
            "Sec-Fetch-Storage-Access": "active",
            "User-Agent": this.ua,
            "X-Requested-With": JM.jmPkgName,
        }
    }

    getCoverUrl(id) {
        return `${this.imageUrl}/media/albums/${id}_3x4.jpg`
    }

    getImageUrl(id, imageName) {
        return `${this.imageUrl}/media/photos/${id}/${imageName}`
    }

    getAvatarUrl(imageName) {
        return `${this.imageUrl}/media/users/${imageName}`
    }

    async init() {
        if (!this.ready) this.ready = this.initializeNetwork().catch(error => {
            console.error(`JM 网络初始化失败，保留可用配置: ${error}`)
        })
        await this.ready
        if (!this.dailyScheduled && this.loadSetting('dailyCheckInTask')) {
            this.dailyScheduled = true
            this.dailyCheckIn(true).catch(error => console.error(String(error)))
        }
    }

    async initializeNetwork() {
        const saved = this.loadData('apiDomains')
        if (Array.isArray(saved) && saved.length) this.overwriteApiDomains(saved)
        const image = this.loadData('imageHost')
        if (typeof image === 'string' && image.startsWith('https://')) this.overwriteImgUrl(image)
        if (this.loadSetting('refreshDomainsOnStart')) await this.refreshApiDomains(false)
        if (this.loadSetting('autoSelectStreams')) await this.measureStreams(false)
        else await this.refreshImgUrl(false)
    }

    async bounded(task, milliseconds = 8000) {
        return Promise.race([
            task,
            new Promise((_, reject) => setTimeout(() => reject(new Error('连接超时')), milliseconds))
        ])
    }

    /**
     *
     * @param showConfirmDialog {boolean}
     */
    async refreshApiDomains(showConfirmDialog) {
        let domainSecret = "diosfjckwpqpdfjkvnqQjsik"
        let title = ""
        let message = ""
        let servers = []
        let domains = []
        let res = null;
        const attempts = []
        for (const url of [
            'https://rup4a04-c02.tos-cn-hongkong.bytepluses.com/newsvr-2025.txt',
            'https://rup4a04-c01.tos-ap-southeast-1.bytepluses.com/newsvr-2025.txt'
        ]) {
            const started = Date.now()
            let stage = '请求'
            try {
                res = await this.bounded(Network.get(url, this.baseHeaders))
                if (res.status !== 200) throw new Error(`HTTP ${res.status}`)
                stage = '解密/解析'
                const json = JSON.parse(this.convertData(res.body, domainSecret))
                servers = [...new Set((json.Server ?? []).filter(domain =>
                    typeof domain === 'string' && /^[a-z0-9.-]+$/i.test(domain)))].slice(0, 4)
                if (!servers.length) throw new Error('响应中没有有效 API 域名')
                attempts.push(`${url}\n获取成功（${Date.now() - started} ms）`)
                console.log(`JM API 域名更新成功: ${url}, ${servers.length} 个域名, ${Date.now() - started} ms`)
                break
            } catch (error) {
                const reason = `${url}\n${stage}失败（${Date.now() - started} ms）: ${String(error)}`
                attempts.push(reason)
                console.error(`JM 域名发布地址不可用: ${reason}`)
            }
        }
        if (servers.length === 0) {
            title = "更新失败"
            message = `保留上次域名（首次使用内置域名）:\n\n`
            servers = JM.apiDomains?.length ? JM.apiDomains : JM.fallbackServers
        } else {
            title = '更新成功'
        }
        for (let i = 0; i < servers.length; i++) {
            message = message + `線路${i + 1}:  ${servers[i]}\n\n`
            domains.push(servers[i])
        }
        message += `\n${title === '更新成功' ? '获取来源' : '失败原因'}:\n${attempts.join('\n\n')}`
        if (showConfirmDialog) {
            await this.ui.showDialog(
                title,
                message,
                [
                    {
                        text: "取消",
                        callback: () => {}
                    },
                    {
                        text: "应用",
                        callback: async () => {
                            this.overwriteApiDomains(domains)
                            this.saveData('apiDomains', domains)
                            this.selectedApiIndex = undefined
                            if (this.loadSetting('autoSelectStreams')) await this.measureStreams(true)
                            else {
                                try { await this.refreshImgUrl(true) }
                                catch (error) {
                                    console.error(`JM API 域名已更新，图片域名刷新失败: ${error}`)
                                    this.ui.showMessage(`API 域名已更新，图片分流刷新失败: ${String(error)}`)
                                }
                            }
                        }
                    }
                ]
            )
        } else {
            this.overwriteApiDomains(domains)
            this.saveData('apiDomains', domains)
            this.selectedApiIndex = undefined
        }
    }

    /**
     *
     * @param showMessage {boolean}
     */
    async refreshImgUrl(showMessage) {
        let index = this.loadSetting('imageStream')
        let res = await this.get(
            `${this.baseUrl}/setting?app_img_shunt=${index}&express=`, true
        )
        let setting = JSON.parse(res)
        if (setting["img_host"]) {
            if (showMessage) {
                this.ui.showMessage(`图片分流 ${index}:\n${setting["img_host"]}`)
            }
            this.overwriteImgUrl(setting["img_host"])
            this.saveData('imageHost', setting['img_host'])
            this.imageSetting = index
        }
    }

    async measureStreams(showMessage = true) {
        if (this.measuring) return this.measuring
        this.measuring = this.measureStreamsOnce(showMessage)
        try { return await this.measuring } finally { this.measuring = null }
    }

    async measureStreamsOnce(showMessage) {
        this.apiSetting = this.loadSetting('apiDomain')
        const api = await Promise.all(JM.apiDomains.map(async (host, index) => {
            const start = Date.now()
            try {
                const data = JSON.parse(await this.getOnce(`https://${host}/setting?app_img_shunt=1&express=`))
                if (!data.img_host) throw new Error('无效 API 响应')
                return { host, index, ms: Date.now() - start }
            } catch (error) { return { host, index, ms: null } }
        }))
        const fastest = api.filter(e => e.ms !== null).sort((a, b) => a.ms - b.ms)[0]
        if (fastest) this.selectedApiIndex = fastest.index
        const images = await Promise.all([1, 2, 3, 4].map(async index => {
            let host = ''
            try {
                const data = JSON.parse(await this.getOnce(`${this.baseUrl}/setting?app_img_shunt=${index}&express=`))
                host = data.img_host
                if (typeof host !== 'string' || !host.startsWith('https://')) throw new Error('无效图片域名')
                const start = Date.now()
                const response = await this.bounded(Network.fetchBytes('GET',
                    `${host}/media/albums/345016_3x4.jpg`, this.getImgHeaders(), null, null))
                const headers = response.headers ?? {}
                const type = headers['content-type'] ?? headers['Content-Type'] ?? ''
                if (response.status !== 200 || !String(type).startsWith('image/') ||
                    !response.body || (response.body.byteLength ?? response.body.length ?? 0) === 0) throw new Error('图片不可用')
                return { host, index, ms: Date.now() - start }
            } catch (error) { return { host, index, ms: null } }
        }))
        const image = images.filter(e => e.ms !== null).sort((a, b) => a.ms - b.ms)[0]
        // /setting may change the server preference. Reapply the chosen stream.
        const chosen = image?.index ?? this.loadSetting('imageStream')
        try {
            const data = JSON.parse(await this.getOnce(`${this.baseUrl}/setting?app_img_shunt=${chosen}&express=`))
            if (image && data.img_host === image.host) {
                this.overwriteImgUrl(image.host)
                this.saveData('imageHost', image.host)
            }
        } catch (error) { console.error(`JM 应用图片分流失败: ${error}`) }
        this.imageSetting = this.loadSetting('imageStream')
        this.streamResults = { api, images, time: new Date().toISOString() }
        this.saveData('streamResults', this.streamResults)
        if (showMessage) await this.showStreamResults()
    }

    async showStreamResults() {
        const results = this.streamResults ?? this.loadData('streamResults')
        const lines = results ? [results.time, 'API（有效响应耗时）',
            ...results.api.map(e => `${e.index + 1}. ${e.host}: ${e.ms === null ? '不可用/超时' : e.ms + ' ms'}`),
            '图片（测试封面下载耗时）',
            ...results.images.map(e => `${e.index}. ${e.host || '未知'}: ${e.ms === null ? '不可用/超时' : e.ms + ' ms'}`)
        ] : ['尚未测速']
        lines.push(`当前 API: ${this.baseUrl}`, `当前图片: ${this.imageUrl}`)
        await this.ui.showDialog('分流测速', lines.join('\n'), [{ text: '关闭', callback: () => {} }])
    }

    async onNetworkSettingChanged(key) {
        await this.init()
        if (key === 'autoSelectStreams' && this.loadSetting(key)) await this.measureStreams(false)
        if (key === 'apiDomain') {
            this.selectedApiIndex = undefined
            this.apiSetting = this.loadSetting(key)
        }
        if (key === 'apiDomain' || key === 'imageStream') await this.refreshImgUrl(false)
    }

    tagCache = new Map()

    normalizeTags(value) {
        if (typeof value === 'string') return value.split(/[,，|]/).map(e => e.trim()).filter(Boolean)
        if (Array.isArray(value)) return value.flatMap(e => this.normalizeTags(e))
        if (value && typeof value === 'object') {
            if (value.name || value.title) return this.normalizeTags(value.name || value.title)
            return Object.values(value).flatMap(e => this.normalizeTags(e))
        }
        return []
    }

    async parseComics(items) {
        return items.map(item => {
            let tags = this.normalizeTags(item.tags ?? item.tag_list ?? item.tag)
            const cached = this.tagCache.get(String(item.id))
            if (!tags.length && cached && Date.now() - cached.time < 3600000) tags = cached.tags
            return this.parseComic({ ...item, tags })
        })
    }

    webHeaders = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36', 'Accept': 'text/html', 'Accept-Encoding': 'gzip, deflate' }
    webDiscovery = null

    webOrigin(value) {
        const match = String(value || '').trim().match(/^(?:https:\/\/)?([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,})\/?$/i)
        if (!match) throw new Error('无效的 JM 网页域名，请填写 HTTPS 域名，不包含路径')
        return `https://${match[1].toLowerCase()}`
    }

    async webDomains() {
        const custom = this.loadSetting('webDomain')
        if (custom && custom.trim()) return [this.webOrigin(custom)]
        const saved = this.loadData('webDomains') || []
        if (saved.length && Date.now() - (this.loadData('webDomainsTime') || 0) < 86400000) return saved
        if (this.webDiscovery) return this.webDiscovery
        this.webDiscovery = (async () => {
            try {
                const response = await this.bounded(Network.get('https://jmcomicgo.org', this.webHeaders))
                if (response.status !== 200) throw new Error(`HTTP ${response.status}`)
                const doc = new HtmlDocument(response.body)
                const domains = []
                try {
                    for (const selector of ['.china span', '.first_line span', '.second_line span', '.international span']) {
                        for (const element of doc.querySelectorAll(selector)) {
                            try { domains.push(this.webOrigin(element.text)) } catch (_) {}
                        }
                    }
                } finally { doc.dispose() }
                const unique = [...new Set(domains)]
                if (!unique.length) throw new Error('发布页没有有效网页域名')
                this.saveData('webDomains', unique)
                this.saveData('webDomainsTime', Date.now())
                return unique
            } catch (error) {
                if (saved.length) return saved
                throw new Error(`JM 网页域名获取失败: ${error}`)
            }
        })()
        try { return await this.webDiscovery } finally { this.webDiscovery = null }
    }

    parseWebList(html, page) {
        const doc = new HtmlDocument(html)
        try {
            const comics = []
            for (const card of doc.querySelectorAll('.list-col')) {
                const link = card.querySelector('a[href^="/album/"]')
                const id = link?.attributes.href?.match(/^\/album\/(\d+)/)?.[1]
                if (!id) continue
                const title = card.querySelector('.video-title')?.text?.trim() || card.querySelector('img')?.attributes.title || `JM${id}`
                const tags = [...new Set(card.querySelectorAll('.tags a, .category-icon .label-category, .category-icon .label-sub').map(e => e.text.trim()).filter(Boolean))]
                this.tagCache.set(id, { tags, time: Date.now() })
                if (this.tagCache.size > 2000) this.tagCache.delete(this.tagCache.keys().next().value)
                comics.push(this.parseComic({ id, name: title, author: card.querySelector('a[href*="main_tag=2"]')?.text?.trim() || '', tags }))
            }
            const summary = doc.querySelector('.well.well-sm')?.text || ''
            if (!comics.length && !/\b0\b/.test(summary)) throw new Error('网页没有可识别的漫画列表，可能需要验证或网页结构已改变')
            let maxPage = Math.max(1, page)
            for (const el of doc.querySelectorAll('.pagination a, .pagination option, link[rel="next"]')) {
                const value = el.attributes.href || el.attributes.value || ''
                const number = value.match(/[?&]page=(\d+)/)?.[1]
                if (number) maxPage = Math.max(maxPage, Number(number))
            }
            const total = doc.querySelector('.well.well-sm .text-white')?.text?.replace(/[,\s+]/g, '')
            if (/^\d+$/.test(total || '')) maxPage = Math.max(maxPage, Math.ceil(Number(total) / 80))
            return { comics, maxPage }
        } finally { doc.dispose() }
    }

    async loadWebList(path, sort, page, keyword, refreshed = false) {
        const match = (sort || 'mr').match(/^(mr|mv|mp|tf)(?:_([mwt]))?$/)
        if (!match) throw new Error('不支持的排序方式')
        let query = `o=${match[1]}&t=${match[2] || 'a'}&page=${page}`
        if (keyword !== undefined) query += `&main_tag=0&search_query=${encodeURIComponent(keyword.trim())}`
        const errors = []
        for (const domain of await this.webDomains()) {
            try {
                const response = await this.bounded(Network.get(`${domain}${path}?${query}`, this.webHeaders))
                if (response.status !== 200) throw new Error(`HTTP ${response.status}`)
                const result = this.parseWebList(response.body, page)
                // Keep the working mirror first without changing the publication timestamp.
                if (!this.loadSetting('webDomain')) {
                    const domains = this.loadData('webDomains') || []
                    this.saveData('webDomains', [domain, ...domains.filter(e => e !== domain)])
                }
                console.log(`JM 网页列表: ${result.comics.length} 张卡片，单页直接解析标签`)
                return result
            } catch (error) { errors.push(`${domain}: ${error}`) }
        }
        if (!refreshed && !this.loadSetting('webDomain')) {
            this.saveData('webDomainsTime', 0)
            return this.loadWebList(path, sort, page, keyword, true)
        }
        throw new Error(`JM 网页列表加载失败\n${errors.join('\n')}`)
    }

    /**
     *
     * @param comic {object}
     * @returns {Comic}
     */
    parseComic(comic) {
        let id = comic.id.toString()
        let author = Array.isArray(comic.author) ? comic.author.join(', ') : (comic.author ?? '')
        let title = comic.name
        let description = `JM${id}`
        let cover = this.getCoverUrl(id)
        let tags = this.normalizeTags(comic.tags ?? comic.tag_list ?? comic.tag)
        if(comic["category"]?.["title"]) {
            tags.push(comic["category"]["title"])
        }
        if(comic["category_sub"]?.["title"]) {
            tags.push(comic["category_sub"]["title"])
        }
        return new Comic({
            id: id,
            title: title,
            subTitle: author,
            cover: cover,
            tags: [...new Set(tags)],
            description: description
        })
    }

    /**
     *
     * @param input {string}
     * @param secret {string}
     * @returns {string}
     */
    convertData(input, secret) {  
        let key = Convert.encodeUtf8(Convert.hexEncode(Convert.md5(Convert.encodeUtf8(secret))))
        let data = Convert.decodeBase64(input)
        let decrypted = Convert.decryptAesEcb(data, key)
        let res = Convert.decodeUtf8(decrypted)
        let start = 0
        while (start < res.length && res[start] !== '{' && res[start] !== '[') {
            start++
        }
        let end = res.length - 1
        while(end > start && res[end] !== '}' && res[end] !== ']') {
            end--
        }
        return res.substring(start, end + 1)
    }

    /**
     *
     * @param url {string}
     * @returns {Promise<string>}
     */
    async get(url, internal = false) {
        const path = url.replace(/^https:\/\/[^/]+/, '')
        if (!internal) {
            await this.init()
            url = this.baseUrl + path
            if (this.imageSetting !== this.loadSetting('imageStream')) {
                try { await this.refreshImgUrl(false) }
                catch (error) {
                    this.imageSetting = this.loadSetting('imageStream')
                    console.error(`JM 图片域名刷新失败，保留原域名: ${error}`)
                }
            }
        }
        try { return await this.getOnce(url) } catch (error) {
            if (internal || !this.loadSetting('autoSelectStreams') ||
                !(error instanceof Error && error.retryable)) throw error
            for (let index = 0; index < JM.apiDomains.length; index++) {
                const alternate = `https://${JM.apiDomains[index]}`
                if (url.startsWith(alternate + '/')) continue
                try {
                    const result = await this.getOnce(alternate + path)
                    this.selectedApiIndex = index
                    return result
                } catch (nextError) {
                    if (!(nextError instanceof Error && nextError.retryable)) throw nextError
                }
            }
            throw error
        }
    }

    async getOnce(url) {
        let time = Math.floor(Date.now() / 1000)
        let kJmSecret = "185Hcomic3PAPP7R"
        let res
        try { res = await this.bounded(Network.get(url, this.getApiHeaders(time))) }
        catch (cause) {
            const error = new Error(`禁漫连接失败 (${url.split('/')[2]}): ${cause}`)
            error.retryable = true
            throw error
        }
        if(res.status !== 200) {
            if(res.status === 401) {
                let json = JSON.parse(res.body)
                let message = json.errorMsg
                if(message === "請先登入會員" && this.isLogged) {
                    throw 'Login expired'
                }
                throw message ?? 'Invalid Status Code: ' + res.status
            }
            const error = new Error(`禁漫服务端 HTTP ${res.status} (${url.split('/')[2]})，可尝试更新域名或切换分流`)
            error.retryable = res.status >= 500
            throw error
        }
        let json = JSON.parse(res.body)
        let data = json.data
        if(typeof data !== 'string') {
            const error = new Error(`禁漫 API 返回无效数据 (${url.split('/')[2]}): ${json.errorMsg ?? '缺少加密数据'}`)
            error.retryable = true
            throw error
        }
        return this.convertData(data, `${time}${kJmSecret}`)
    }

    async post(url, body) {
        await this.init()
        url = this.baseUrl + url.replace(/^https:\/\/[^/]+/, '')
        let time = Math.floor(Date.now() / 1000)
        let kJmSecret = "185Hcomic3PAPP7R"
        let res = await Network.post(url, {
            ...this.getApiHeaders(time),
            "Content-Type": "application/x-www-form-urlencoded"
        }, body)
        if(res.status !== 200) {
            if(res.status === 401) {
                let json = JSON.parse(res.body)
                let message = json.errorMsg
                if(message === "請先登入會員" && this.isLogged) {
                    throw 'Login expired'
                }
                throw message ?? 'Invalid Status Code: ' + res.status
            }
            throw 'Invalid Status Code: ' + res.status
        }
        let json = JSON.parse(res.body)
        let data = json.data
        if(typeof data !== 'string') {
            throw 'Invalid Data'
        }
        return this.convertData(data, `${time}${kJmSecret}`)
    }

    async dailyCheckIn(isTask = false) {
        if (this.dailyCheckInInProgress) return
        this.dailyCheckInInProgress = true
        const throwError = (msg) => {
            this.ui.showMessage(msg)
            throw msg
        }
        try {
            const lastCheckInDate = this.loadData("lastCheckInDate")
            const today = new Date().toLocaleDateString('zh-CN')
            if (lastCheckInDate && lastCheckInDate === today) {
                if (isTask) return
                throwError("今日已签到")
            }
            if (!this.isLogged) {
                if (isTask) return
                throwError("请先登录再签到")
            }
            const uid = this.loadData("uid")
            if (!uid) {
                throwError("无效的用户ID，请重新登录")
            }
            const checkRecordRes = await this.get(`${this.baseUrl}/daily?user_id=${uid}`)
            const checkRecord = JSON.parse(checkRecordRes)
            if (!('daily_id' in checkRecord)) {
                throwError("无效的签到ID，签到失败")
            }
            const daily_id = checkRecord.daily_id
            const checkResultRes = await this.post(`${this.baseUrl}/daily_chk`, `user_id=${uid}&daily_id=${daily_id}`)
            const checkResult = JSON.parse(checkResultRes)
            if (!checkResult.msg) {
                throwError("签到结果无效，签到失败")
            }
            this.ui.showMessage(checkResult.msg)
            this.saveData("lastCheckInDate", today)
        } finally {
            this.dailyCheckInInProgress = false
        }
    }

    // [Optional] account related
    account = {
        /**
         * [Optional] login with account and password, return any value to indicate success
         * @param account {string}
         * @param pwd {string}
         * @returns {Promise<any>}
         */
        login: async (account, pwd) => {
            let time = Math.floor(Date.now() / 1000)
            let res = await this.post(
                `${this.baseUrl}/login`,
                `username=${encodeURIComponent(account)}&password=${encodeURIComponent(pwd)}`
            )
            let json = JSON.parse(res)
            if (json.uid) {
                this.saveData("uid", json.uid)
            }
            if (this.loadSetting('dailyCheckInTask')) {
                this.dailyCheckIn(true).catch(error => console.error(String(error)))
            }
            return "ok"
        },

        /**
         * logout function, clear account related data
         */
        logout: () => {
            for (let url of JM.apiDomains) {
                Network.deleteCookies(url)
            }
        },

        // {string?} - register url
        registerWebsite: null
    }

    // explore page list
    explore = [
        {
            // title of the page.
            // title is used to identify the page, it should be unique
            title: "禁漫天堂",

            /// multiPartPage or multiPageComicList or mixed
            type: "multiPartPage",

            /**
             * load function
             * @param page {number | null} - page number, null for `singlePageWithMultiPart` type
             * @returns {{}}
             * - for `multiPartPage` type, return [{title: string, comics: Comic[], viewMore: string?}]
             * - for `multiPageComicList` type, for each page(1-based), return {comics: Comic[], maxPage: number}
             * - for `mixed` type, use param `page` as index. for each index(0-based), return {data: [], maxPage: number?}, data is an array contains Comic[] or {title: string, comics: Comic[], viewMore: string?}
             */
            load: async (page) => {
                let res = await this.get(`${this.baseUrl}/promote?page=0`)
                let result = []

                for(let e of JSON.parse(res)) {
                    let title = e["title"]
                    let type = e.type
                    let id = e.id.toString()
                    if (type === 'category_id') {
                        id = e.slug
                    }
                    if (['library', 'novels'].includes(type)) {
                        continue
                    }
                    let comics = await this.parseComics(e.content)
                    result.push({
                        title: e.title,
                        comics: comics,
                        viewMore: `category:${title}@${id}`
                    })
                }

                return result
            },
        }
    ]

    // categories
    category = {
        /// title of the category page, used to identify the page, it should be unique
        title: "禁漫天堂",
        parts: [
            {
                name: "每週必看",
                type: "fixed",
                categories: ["每週必看"],
                itemType: "category",
            },
            {
                name: "成人A漫",
                type: "fixed",
                categories: ["最新A漫", "同人", "單本", "短篇", "其他類", "韓漫", "美漫", "Cosplay", "3D", "禁漫漢化組"],
                itemType: "category",
                categoryParams: [
                    "0",
                    "doujin",
                    "single",
                    "short",
                    "another",
                    "hanman",
                    "meiman",
                    "another_cosplay",
                    "3D",
                    "禁漫漢化組"
                ],
            },
            {
                name: "主題A漫",
                type: "fixed",
                categories: [
                    '無修正',
                    '劇情向',
                    '青年漫',
                    '校服',
                    '純愛',
                    '人妻',
                    '教師',
                    '百合',
                    'Yaoi',
                    '性轉',
                    'NTR',
                    '女裝',
                    '癡女',
                    '全彩',
                    '女性向',
                    '完結',
                    '純愛',
                    '禁漫漢化組'
                ],
                itemType: "search",
            },
            {
                name: "角色扮演",
                type: "fixed",
                categories: [
                    '御姐',
                    '熟女',
                    '巨乳',
                    '貧乳',
                    '女性支配',
                    '教師',
                    '女僕',
                    '護士',
                    '泳裝',
                    '眼鏡',
                    '連褲襪',
                    '其他制服',
                    '兔女郎'
                ],
                itemType: "search",
            },
            {
                name: "特殊PLAY",
                type: "fixed",
                categories: [
                    '群交',
                    '足交',
                    '束縛',
                    '肛交',
                    '阿黑顏',
                    '藥物',
                    '扶他',
                    '調教',
                    '野外露出',
                    '催眠',
                    '自慰',
                    '觸手',
                    '獸交',
                    '亞人',
                    '怪物女孩',
                    '皮物',
                    'ryona',
                    '騎大車'
                ],
                itemType: "search",
            },
            {
                name: "特殊PLAY",
                type: "fixed",
                categories: ['CG', '重口', '獵奇', '非H', '血腥暴力', '站長推薦'],
                itemType: "search",
            },
        ],
        // enable ranking page
        enableRankingPage: true,
    }

    /// category comic loading related
    categoryComics = {
        /**
         * load comics of a category
         * @param category {string} - category name
         * @param param {string?} - category param
         * @param options {string[]} - options from optionList
         * @param page {number} - page number
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        load: async (category, param, options, page) => {
            if (category !== "每週必看") {
                param ??= category
                // API promotion identifiers are not website category slugs.
                if (/^[1-9]\d*$/.test(String(param))) {
                    const data = JSON.parse(await this.get(`${this.baseUrl}/categories/filter?o=${options[0]}&c=${encodeURIComponent(param)}&page=${page}`))
                    return { comics: await this.parseComics(data.content), maxPage: Math.ceil(data.total / 80) }
                }
                const searchCategories = { another_cosplay: 'Cosplay', '3D': '3D', '禁漫漢化組': '禁漫漢化組' }
                if (searchCategories[param]) return this.loadWebList('/search/photos', options[0], page, searchCategories[param])
                const path = param === '0' ? '/albums' : `/albums/${encodeURIComponent(param)}`
                return this.loadWebList(path, options[0], page)
            } else {
                let res = await this.get(`${this.baseUrl}/week/filter?id=${options[0]}&type=${options[1]}&page=0`)
                let data = JSON.parse(res)
                let comics = await this.parseComics(data.list)
                return {
                    comics: comics,
                    maxPage: 1
                }
            }
        },
        /**
         * [Optional] load options dynamically. If `optionList` is provided, this will be ignored.
         * @param category {string}
         * @param param {string?}
         * @return {Promise<{options: string[], label?: string}[]>} - return a list of option group, each group contains a list of options
         */
        optionLoader: async (category, param) => {
            if (category !== "每週必看") {
                return [
                    {
                        label: "排序",
                        // For a single option, use `-` to separate the value and text, left for value, right for text
                        options: [
                            "mr-最新",
                            "mv-總排行",
                            "mv_m-月排行",
                            "mv_w-周排行",
                            "mv_t-日排行",
                            "mp-最多圖片",
                            "tf-最多喜歡",
                        ],
                    }
                ]
            } else {
                let res = await this.get(`${this.baseUrl}/week`)
                let data = JSON.parse(res)
                let options = []
                for (let e of data["categories"]) {
                    options.push(`${e["id"]}-${e["time"]}`)
                }
                return [
                    {
                        label: "時間",
                        options: options,
                    },
                    {
                        label: "類型",
                        options: [
                          "manga-日漫",
                          "hanman-韓漫",
                          "another-其他",
                        ]
                    }
                ]
            }
        },
        ranking: {
            // For a single option, use `-` to separate the value and text, left for value, right for text
            options: [
                "mv-總排行",
                "mv_m-月排行",
                "mv_w-周排行",
                "mv_t-日排行",
            ],
            /**
             * load ranking comics
             * @param option {string} - option from optionList
             * @param page {number} - page number
             * @returns {Promise<{comics: Comic[], maxPage: number}>}
             */
            load: async (option, page) => {
                return this.categoryComics.load("總排行", "0", [option], page)
            }
        }
    }

    /// search related
    search = {
        /**
         * load search result
         * @param keyword {string}
         * @param options {(string | null)[]} - options from optionList
         * @param page {number}
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        load: async (keyword, options, page) => {
            return this.loadWebList('/search/photos', options[0], page, keyword)
        },

        // provide options for search
        optionList: [
            {
                type: "select",
                // For a single option, use `-` to separate the value and text, left for value, right for text
                options: [
                    "mr-最新",
                    "mv-總排行",
                    "mv_m-月排行",
                    "mv_w-周排行",
                    "mv_t-日排行",
                    "mp-最多圖片",
                    "tf-最多喜歡",
                ],
                // option label
                label: "排序",
            }
        ],
    }

    // favorite related
    favorites = {
        multiFolder: true,
        /**
         * add or delete favorite.
         * throw `Login expired` to indicate login expired, App will automatically re-login and re-add/delete favorite
         * @param comicId {string}
         * @param folderId {string}
         * @param isAdding {boolean} - true for add, false for delete
         * @param favoriteId {string?} - [Comic.favoriteId]
         * @returns {Promise<any>} - return any value to indicate success
         */
        addOrDelFavorite: async (comicId, folderId, isAdding, favoriteId) => {
            if (isAdding) {
                await this.post(`${this.baseUrl}/favorite`, `aid=${comicId}`)
                await this.post(`${this.baseUrl}/favorite_folder`, `type=move&folder_id=${folderId}&aid=${comicId}`)
            } else {
                await this.post(`${this.baseUrl}/favorite`, `aid=${comicId}`)
            }
        },
        /**
         * load favorite folders.
         * throw `Login expired` to indicate login expired, App will automatically re-login retry.
         * if comicId is not null, return favorite folders which contains the comic.
         * @param comicId {string?}
         * @returns {Promise<{folders: {[p: string]: string}, favorited: string[]}>} - `folders` is a map of folder id to folder name, `favorited` is a list of folder id which contains the comic
         */
        loadFolders: async (comicId) => {
            let res = await this.get(`${this.baseUrl}/favorite`)
            let folders = {
                "0": this.translate("All")
            }
            let json = JSON.parse(res)
            for (let e of json.folder_list) {
                folders[e.FID.toString()] = e.name
            }
            return {
                folders: folders,
                favorited: []
            }
        },
        /**
         * add a folder
         * @param name {string}
         * @returns {Promise<any>} - return any value to indicate success
         */
        addFolder: async (name) => {
            await this.post(`${this.baseUrl}/favorite_folder`, `type=add&folder_name=${name}`)
        },
        /**
         * delete a folder
         * @param folderId {string}
         * @returns {Promise<void>} - return any value to indicate success
         */
        deleteFolder: async (folderId) => {
            await this.post(`${this.baseUrl}/favorite_folder`, `type=del&folder_id=${folderId}`)
        },
        /**
         * load comics in a folder
         * throw `Login expired` to indicate login expired, App will automatically re-login retry.
         * @param page {number}
         * @param folder {string?} - folder id, null for non-multi-folder
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        loadComics: async (page, folder) => {
            let order = this.loadSetting('favoriteOrder')
            let res = await this.get(`${this.baseUrl}/favorite?folder_id=${folder}&page=${page}&o=${order}`)
            let json = JSON.parse(res)
            let total = json.total
            let maxPage = Math.ceil(total / 20)
            let comics = await this.parseComics(json.list)
            return {
                comics: comics,
                maxPage: maxPage
            }
        },
        singleFolderForSingleComic: true,
    }

    /// single comic related
    comic = {
        /**
         * load comic info
         * @param id {string}
         * @returns {Promise<ComicDetails>}
         */
        loadInfo: async (id) => {
            if (id.startsWith('jm')) {
                id = id.substring(2)
            }
            let res = await this.get(`${this.baseUrl}/album?id=${id}`);
            let data = JSON.parse(res)
            let author = data.author ?? []
            let works = data.works ?? []
            let actors = data.actors ?? []
            let chapters = new Map()
            let series = (data.series ?? []).sort((a, b) => a.sort - b.sort)
            for(let e of series) {
                let title = e.name ?? ''
                title = title.trim()
                if(title.length === 0) {
                    title = `第${e["sort"]}話`
                }
                let id = e.id.toString()
                chapters.set(id, title)
            }
            if(chapters.size === 0) {
                chapters.set(id, '第1話')
            }
            let tags = this.normalizeTags(data.tags)
            this.tagCache.set(String(id), { tags, time: Date.now() })
            let related = await this.parseComics(data.related_list ?? [])
            let updateTimeStamp = data["addtime"];
            let date = new Date(updateTimeStamp * 1000)
            let updateDate = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

            return new ComicDetails({
                title: data.name,
                cover: this.getCoverUrl(id),
                description: data.description,
                likesCount: Number(data.likes),
                chapters: chapters,
                tags: {
                    "ID": [`JM${id}`],
                    "作者": author,
                    "标签": tags,
                    "作品": works,
                    "角色": actors,
                    "浏览量": data.total_views ? [data.total_views] : [],
                },
                recommend: related,
                isFavorite: data.is_favorite ?? false,
                isLiked: data.liked ?? false,
                updateTime: updateDate,
            })
        },
        /**
         * load images of a chapter
         * @param comicId {string}
         * @param epId {string?}
         * @returns {Promise<{images: string[]}>}
         */
        loadEp: async (comicId, epId) => {
            let res = await this.get(`${this.baseUrl}/chapter?id=${epId}`);
            let data = JSON.parse(res)
            let images = data.images.map((e) => this.getImageUrl(epId, e))
            return {
                images: images
            }
        },
        /**
         * [Optional] provide configs for an image loading
         * @param url
         * @param comicId
         * @param epId
         * @returns {{} | Promise<{}>}
         */
        onImageLoad: (url, comicId, epId) => {
            const scrambleId = 220980
            let pictureName = "";
            for (let i = url.length - 1; i >= 0; i--) {
                if (url[i] === '/') {
                    pictureName = url.substring(i + 1, url.length - 5);
                    break;
                }
            }
            epId = Number(epId);
            let num = 0
            if(epId < scrambleId) {
                num = 0
            } else if (epId < 268850) {
                num = 10
            } else if (epId > 421926) {
                let str = epId.toString() + pictureName
                let bytes = Convert.encodeUtf8(str)
                let hash = Convert.md5(bytes)
                let hashStr = Convert.hexEncode(hash)
                let charCode = hashStr.charCodeAt(hashStr.length-1)
                let remainder = charCode % 8
                num = remainder * 2 + 2
            } else {
                let str = epId.toString() + pictureName
                let bytes = Convert.encodeUtf8(str)
                let hash = Convert.md5(bytes)
                let hashStr = Convert.hexEncode(hash)
                let charCode = hashStr.charCodeAt(hashStr.length-1)
                let remainder = charCode % 10
                num = remainder * 2 + 2
            }
            if (num <= 1) {
                return {}
            }
            return {
                headers: this.getImgHeaders(),
                // gif 图片不需要修改
                modifyImage: url.endsWith(".gif") ? null : `
                    let modifyImage = (image) => {
                        const num = ${num}
                        let blockSize = Math.floor(image.height / num)
                        let remainder = image.height % num
                        let blocks = []
                        for(let i = 0; i < num; i++) {
                            let start = i * blockSize
                            let end = start + blockSize + (i !== num - 1 ? 0 : remainder)
                            blocks.push({
                                start: start,
                                end: end
                            })
                        }
                        let res = Image.empty(image.width, image.height)
                        let y = 0
                        for(let i = blocks.length - 1; i >= 0; i--) {
                            let block = blocks[i]
                            let currentHeight = block.end - block.start
                            res.fillImageRangeAt(0, y, image, 0, block.start, image.width, currentHeight)
                            y += currentHeight
                        }
                        return res
                    }
                `,
            }
        },
        /**
         * [Optional] provide configs for a thumbnail loading
         * @param url {string}
         * @returns {{}}
         */
        onThumbnailLoad: (url) => {
            return {
                headers: this.getImgHeaders()
            }
        },
        /**
         * [Optional] like or unlike a comic
         * @param id {string}
         * @param isLike {boolean} - true for like, false for unlike
         * @returns {Promise<void>}
         */
        likeComic: async (id, isLike) => {
            let res = await this.post(`${this.baseUrl}/like`, `id=${id}`)
            let json = JSON.parse(res)
            if (json.code !== 200 || json.status === 'error') {
                throw json.msg ?? 'Failed to like/unlike comic'
            }
            return "ok"
        },
        /**
         * [Optional] load comments
         * @param comicId {string}
         * @param subId {string?} - ComicDetails.subId
         * @param page {number}
         * @param replyTo {string?} - commentId to reply, not null when reply to a comment
         * @returns {Promise<{comments: Comment[], maxPage: number?}>}
         */
        loadComments: async (comicId, subId, page, replyTo) => {
            if (replyTo != null) {
                let replies = JM.commentReplies[comicId]?.[replyTo] ?? []
                return {
                    comments: replies,
                    maxPage: 1
                }
            }
            let res = await this.get(`${this.baseUrl}/forum?mode=manhua&aid=${comicId}&page=${page}`)
            let json = JSON.parse(res)
            const pageSize = 6
            if (page === 1) {
                JM.commentReplies[comicId] = {}
            }
            if (JM.commentReplies[comicId] == null) {
                JM.commentReplies[comicId] = {}
            }
            let comicReplies = JM.commentReplies[comicId]
            let parseContent = (content) => {
                if (content == null) return ''
                let start = content.indexOf('>')
                let end = content.lastIndexOf('<')
                if (start === -1 || end === -1 || end <= start) return content
                return content.substring(start + 1, end)
            }
            return {
                comments: json.list.map((e) => {
                    let replys = (e.replys ?? []).map((r) => new Comment({
                        avatar: this.getAvatarUrl(r.photo),
                        userName: r.username,
                        time: r.addtime,
                        content: parseContent(r.content),
                    }))
                    let comment = {
                        avatar: this.getAvatarUrl(e.photo),
                        userName: e.username,
                        time: e.addtime,
                        content: parseContent(e.content),
                    }
                    if (replys.length > 0) {
                        comment.id = e.CID.toString()
                        comment.replyCount = replys.length
                        comicReplies[comment.id] = replys
                    }
                    return new Comment(comment)
                }),
                maxPage: Math.floor(json.total / pageSize) + 1
            }
        },
        /**
         * [Optional] send a comment, return any value to indicate success
         * @param comicId {string}
         * @param subId {string?} - ComicDetails.subId
         * @param content {string}
         * @param replyTo {string?} - commentId to reply, not null when reply to a comment
         * @returns {Promise<any>}
         */
        sendComment: async (comicId, subId, content, replyTo) => {
            let res = await this.post(`${this.baseUrl}/comment`, `aid=${comicId}&comment=${encodeURIComponent(content)}&status=undefined`)
            let json = JSON.parse(res)
            if (json.status === "fail") {
                throw json.msg ?? 'Failed to send comment'
            }
            return "ok"
        },
        // {string?} - regex string, used to identify comic id from user input
        idMatch: "^(\\d+|jm\\d+)$",
        /**
         * [Optional] Handle tag click event
         * @param namespace {string}
         * @param tag {string}
         * @returns {{action: string, keyword: string, param: string?}}
         */
        onClickTag: (namespace, tag) => {
            return {
                action: 'search',
                keyword: tag,
            }
        },
    }


    /*
    [Optional] settings related
    Use this.loadSetting to load setting
    ```
    let setting1Value = this.loadSetting('setting1')
    console.log(setting1Value)
    ```
     */
    settings = {
        autoSelectStreams: {
            title: '自动选择最快分流（API 和图片）',
            type: 'switch',
            default: false,
        },
        measureStreams: {
            title: '测速并选择最快分流',
            type: 'callback',
            buttonText: '测速',
            callback: async () => { await this.init(); await this.measureStreams(true) },
        },
        streamResults: {
            title: '查看分流延迟与当前域名',
            type: 'callback',
            buttonText: '查看',
            callback: () => this.showStreamResults(),
        },
        webDomain: {
            title: '网页列表域名（留空自动获取；分类与搜索直接读取卡片标签）',
            type: 'input',
            default: '',
        },
        refreshDomains: {
            title: "更新API域名",
            type: "callback",
            buttonText: "更新",
            callback: () => this.refreshApiDomains(true)
        },
        refreshDomainsOnStart: {
            title: "启动时更新API域名",
            type: "switch",
            default: true,
        },
        apiDomain: {
            title: "API域名",
            type: "select",
            options: [
                {
                    value: '1',
                    text: '分流1',
                },
                {
                    value: '2',
                    text: '分流2',
                },
                {
                    value: '3',
                    text: '分流3',
                },
                {
                    value: '4',
                    text: '分流4',
                },
            ],
            default: "1",
        },
        imageStream: {
            title: "图片分流",
            type: "select",
            options: [
                {
                    value: '1',
                    text: '分流1',
                },
                {
                    value: '2',
                    text: '分流2',
                },
                {
                    value: '3',
                    text: '分流3',
                },
                {
                    value: '4',
                    text: '分流4',
                },
            ],
            default: "1",
        },
        favoriteOrder: {
            title: "收藏夹漫画排序模式",
            type: "select",
            options: [
                {
                    value: 'mr',
                    text: '最新收藏',
                },
                {
                    value: 'mp',
                    text: '最新更新',
                }
            ],
            default: 'mr'
        },
        dailyCheckInTask: {
            title: "每日自动签到",
            type: "switch",
            default: false
        },
        dailyCheckIn: {
            title: "手动签到",
            type: "callback",
            buttonText: "签到",
            callback: () => this.dailyCheckIn()
        },
    }

    // [Optional] translations for the strings in this config
    translation = {
        'zh_CN': {
            'Refresh Domain List': '刷新域名列表',
            'Refresh': '刷新',
            'Refresh Domain List on Startup': '启动时刷新域名列表',
            'Api Domain': 'Api域名',
            'Image Stream': '图片分流',
            'Favorite Order': '收藏夹排序',
            'Daily Check-in Task': '每日自动签到',
            'Manual Check-In': '手动签到',
            'Check-In': '签到',
            'Add Time': '添加时间',
            'Update Time': '更新时间',
            'All': '全部',
            'Author': '作者',
            'Tag': '标签',
            'Work': '作品',
            'Actor': '角色',
            'View': '浏览量',
        },
        'zh_TW': {
            'Refresh Domain List': '刷新域名列表',
            'Refresh': '刷新',
            'Refresh Domain List on Startup': '啟動時刷新域名列表',
            'Api Domain': 'Api域名',
            'Image Stream': '圖片分流',
            'Favorite Order': '收藏夾排序',
            'Daily Check-in Task': '每日自動簽到',
            'Manual Check-In': '手動簽到',
            'Check-In': '簽到',
            'Add Time': '添加時間',
            'Update Time': '更新時間',
            'All': '全部',
            'Author': '作者',
            'Tag': '標籤',
            'Work': '作品',
            'Actor': '角色',
            'View': '瀏覽量',
        },
    }
}

