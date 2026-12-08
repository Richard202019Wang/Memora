# Memora · 忆境

Memora 的目标是让你保存个人资料，日后能用自己的话找回来。第一课只做一件事，亲手把一条中英文笔记从 HTTP 请求送进 Java，再读回来。

**当前是单人本机练习版。** 服务只监听 127.0.0.1。笔记存在 Java 进程的内存里，停止服务后就会消失。暂时没有账号、数据库和 AI，请使用练习数据。

## 第一课 · 让笔记跑通一次往返

先在仓库根目录打开终端，确认环境。项目使用 JDK 21 和 Maven 3.9.x。

```sh
java -version
javac -version
mvn -v
cd memora-server
mvn clean verify
java -jar target/memora-server-0.1.0-SNAPSHOT.jar
```

第一次构建需要联网下载依赖。看到 `Started MemoraApplication` 后保留这个终端，在浏览器中打开 [最近的笔记](http://127.0.0.1:8080/api/v1/memories)。空列表 `[]` 表示服务已经能回答请求。

在另一个终端保存一条笔记。

```sh
curl -i http://127.0.0.1:8080/api/v1/memories \
  -H 'Content-Type: application/json' \
  -d '{"title":"周末计划","content":"Try the sushi at Miku."}'
```

看到 `201 Created` 后刷新浏览器。响应的 `Location` 指向新笔记，第一次保存时可以打开 [第一条笔记](http://127.0.0.1:8080/api/v1/memories/1)。在运行服务的终端按 Ctrl+C 可以停止服务。

| 工具 | 这次实验中做了什么 |
| --- | --- |
| JDK | `javac` 编译 Java 源文件，`java` 启动 JVM 执行程序。 |
| Maven | 读 [pom.xml](memora-server/pom.xml)，下载依赖，调用编译器、运行测试，并通过 Spring Boot 插件生成可执行 JAR。 |
| Spring Boot | 从 [main 方法](memora-server/src/main/java/com/memora/MemoraApplication.java) 启动内嵌 Web 服务器，配置 HTTP 路由和 JSON 转换。 |

## 跟着一条请求读代码

1. [MemoryController](memora-server/src/main/java/com/memora/memory/MemoryController.java) 通过 `@PostMapping` 接收保存请求。`@RequestBody` 把 JSON 转换为 Java 对象。
2. [CreateMemoryRequest](memora-server/src/main/java/com/memora/memory/CreateMemoryRequest.java) 定义输入规则。`@Valid` 触发校验，标题和正文都不能为空，长度上限分别为 120 和 10,000。
3. [MemoryService](memora-server/src/main/java/com/memora/memory/MemoryService.java) 分配 ID、记录时间并保存到内存。Spring 自动把服务对象传给 Controller 的构造方法，这叫依赖注入。
4. [Memory](memora-server/src/main/java/com/memora/memory/Memory.java) 描述返回的数据。Spring 把它转换成 JSON，发回客户端。

| 请求 | 成功时 | 可以尝试的边界 |
| --- | --- | --- |
| POST /api/v1/memories | 201 和新笔记 | 把正文改成空格，观察 400 |
| GET /api/v1/memories | 200 和最新的 20 条，最新在前 | 连续添加两家餐厅，检查顺序 |
| GET /api/v1/memories/{id} | 200 和指定笔记 | 查询不存在的 ID，观察 404 |

[自动化测试](memora-server/src/test/java/com/memora/memory/MemoryApiTests.java) 会检查中英文往返、无效输入、找不到记录和最近 20 条的顺序。在 memora-server 目录运行 `mvn test` 即可重跑。

**课后实验**　停止并重新启动程序，刷新列表。为什么编译出的 JAR 还在，笔记却消失了？下一课将用 PostgreSQL 让数据跨重启保存。
