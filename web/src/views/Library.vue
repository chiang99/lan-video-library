<template>
  <div
    class="library"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <!-- 标题区 -->
    <div class="lib-head">
      <div class="lib-title">
        {{ pageTitle }} <span class="lib-count">共 {{ total }} 个</span>
      </div>
      <div class="head-actions">
        <el-button text class="head-btn" @click="openTrash"><el-icon><Delete /></el-icon><span>回收站</span></el-button>
        <el-button text class="head-btn" :type="selectMode ? 'primary' : ''" @click="selectMode ? exitSelectMode() : enterSelectMode()">
          <el-icon><Select /></el-icon><span>{{ selectMode ? '退出多选' : '多选' }}</span>
        </el-button>
        <div v-if="!isMobile" class="view-toggle">
          <button type="button" :class="{ on: viewMode === 'grid' }" title="网格视图" @click="setView('grid')"><el-icon><Grid /></el-icon></button>
          <button type="button" :class="{ on: viewMode === 'list' }" title="列表视图" @click="setView('list')"><el-icon><List /></el-icon></button>
        </div>
      </div>
    </div>

    <!-- 筛选栏 -->
    <div class="filter-bar">
      <div class="left">
        <el-radio-group v-model="filters.type" @change="reload" class="type-group">
          <el-radio-button value="">全部</el-radio-button>
          <el-radio-button value="video">视频</el-radio-button>
          <el-radio-button value="image">图片</el-radio-button>
          <el-radio-button value="audio">音频</el-radio-button>
          <el-radio-button value="doc">文档</el-radio-button>
        </el-radio-group>
        <el-select v-model="filters.category" placeholder="类目" clearable filterable allow-create default-first-option class="w-140" @change="reload">
          <el-option v-for="c in categoryOptions" :key="c" :label="c" :value="c" />
        </el-select>
        <el-select v-model="filters.brand" placeholder="品牌" clearable filterable allow-create default-first-option class="w-140" @change="reload">
          <el-option v-for="b in brandOptions" :key="b" :label="b" :value="b" />
        </el-select>
        <el-select v-model="statusSelectValue" placeholder="状态" class="w-190 status-filter" popper-class="status-dropdown" @change="onStatusSelectChange">
          <el-option label="全部" value="">
            <span class="sf-opt"><span class="sf-label">全部</span><span class="sf-count">{{ stats.total || 0 }}</span></span>
          </el-option>
          <el-option v-for="o in statusOptions" :key="o.key" :label="o.label" :value="o.key">
            <span class="sf-opt"><span class="sf-label">{{ o.label }}</span><span class="sf-count">{{ o.count }}</span></span>
          </el-option>
          <el-option label="★ 收藏" value="__fav__">
            <span class="sf-opt"><span class="sf-label">★ 收藏</span><span class="sf-count">{{ stats.favorite || 0 }}</span></span>
          </el-option>
        </el-select>
        <el-select v-model="filters.tag" placeholder="标签" multiple collapse-tags collapse-tags-tooltip clearable filterable allow-create default-first-option class="w-160" @change="reload">
          <el-option v-for="t in tagOptions" :key="t" :label="t" :value="t" />
        </el-select>
        <el-select v-model="filters.sort" placeholder="排序" class="w-160 sort-select" @change="reload">
          <el-option v-for="s in SORT_OPTIONS" :key="s.value" :label="s.label" :value="s.value" />
        </el-select>
      </div>
      <div class="right">
        <el-input v-model="filters.search" placeholder="搜索名称 / 备注 / 标签 / 作者 / ID" clearable class="w-240" @input="onSearchInput" @keyup.enter="onSearchEnter" @clear="onSearchClear">
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
        <el-button class="m-filter-btn" :type="activeFilterCount ? 'primary' : 'default'" plain @click="filterSheet = true">
          筛选<span v-if="activeFilterCount" class="fc-badge">{{ activeFilterCount }}</span>
        </el-button>
        <el-button v-if="isAdmin" class="act-btn" :loading="scanning" @click="rescan"><el-icon v-if="!scanning"><Refresh /></el-icon> {{ scanning ? '后台扫描中' : '重新扫描' }}</el-button>
        <el-button class="act-btn" type="primary" @click="pickUpload"><el-icon><Upload /></el-icon> 上传入库</el-button>
        <input ref="fileInput" type="file" hidden multiple @change="onUploadChange" />
      </div>
    </div>

    <el-alert
      v-if="scanning"
      class="scan-alert"
      type="info"
      :closable="false"
      show-icon
      :title="scanStatusText"
    />

    <!-- 已生效筛选 chips -->
    <div v-if="chips.length" class="chips-row">
      <span v-for="c in chips" :key="c.key" class="fchip">
        {{ c.label }}
        <button type="button" aria-label="移除筛选" @click="c.rm()"><el-icon><Close /></el-icon></button>
      </span>
      <button type="button" class="fchip-clear" @click="resetAll">清空全部</button>
    </div>

    <!-- 首次加载骨架 -->
    <div v-if="loading" class="grid">
      <div v-for="n in 12" :key="n" class="sk-card">
        <div class="lv-skeleton sk-cover"></div>
        <div class="lv-skeleton sk-line"></div>
        <div class="lv-skeleton sk-line short"></div>
      </div>
    </div>

    <!-- 网格视图 -->
    <template v-else-if="effectiveView === 'grid'">
      <div v-if="list.length" class="grid">
        <MaterialCard
          v-for="item in list"
          :key="item.id"
          :item="item"
          :select-mode="selectMode"
          :selected="isSelected(item.id)"
          @open="openDetail"
          @toggle="toggleSelect"
          @favorite="toggleFavorite"
          @status="onCardStatus"
          @longpress="onCardLongPress"
        />
      </div>
      <div v-else class="empty-box">
        <el-empty :description="emptyText" :image-size="96">
          <el-button v-if="hasAnyFilter" type="primary" plain @click="resetAll">清空筛选</el-button>
        </el-empty>
      </div>
    </template>

    <!-- 列表视图（仅桌面） -->
    <template v-else>
      <div v-if="list.length" class="list-view">
        <div class="lv-head">
          <span class="c-check"></span>
          <span class="c-name">名称</span>
          <span class="c-status">状态</span>
          <span class="c-cat">类目</span>
          <span class="c-brand">品牌</span>
          <span class="c-size">大小</span>
          <span class="c-star"></span>
        </div>
        <div
          v-for="item in list"
          :key="item.id"
          class="lv-row"
          :class="{ selected: selectMode && isSelected(item.id) }"
          @click="selectMode ? toggleSelect(item) : openDetail(item)"
        >
          <span class="c-check">
            <el-checkbox v-if="selectMode" :model-value="isSelected(item.id)" @click.stop @change="toggleSelect(item)" />
          </span>
          <div class="c-name">
            <div class="lv-thumb">
              <img v-if="item.posterUrl" :src="withToken(item.posterUrl)" alt="" loading="lazy" />
              <el-icon v-else><VideoCamera /></el-icon>
              <span v-if="item.duration" class="lv-dur">{{ fmtDuration(item.duration) }}</span>
            </div>
            <div class="lv-text">
              <div class="lv-title" :title="item.name">{{ item.name }}</div>
              <div class="lv-sub">{{ item.author || '—' }} · {{ fmtRelative(item.updatedAt) }}</div>
            </div>
          </div>
          <span class="c-status"><span class="lv-status" :class="'tone-' + statusTone(item.status)">{{ item.status }}</span></span>
          <span class="c-cat">{{ item.category || '—' }}</span>
          <span class="c-brand">{{ item.brand || '—' }}</span>
          <span class="c-size">{{ item.sizeText }}</span>
          <span class="c-star">
            <button type="button" class="row-star" :class="{ on: item.favorite }" :title="item.favorite ? '取消收藏' : '收藏'" @click.stop="toggleFavorite(item)">
              <el-icon><StarFilled v-if="item.favorite" /><Star v-else /></el-icon>
            </button>
          </span>
        </div>
      </div>
      <div v-else class="empty-box">
        <el-empty :description="emptyText" :image-size="96">
          <el-button v-if="hasAnyFilter" type="primary" plain @click="resetAll">清空筛选</el-button>
        </el-empty>
      </div>
    </template>

    <!-- 桌面分页 -->
    <div v-if="!loading && !isMobile && total > pageSize" class="pager">
      <el-pagination
        layout="total, prev, pager, next"
        :total="total"
        :page-size="pageSize"
        :current-page="page"
        @current-change="onPage"
      />
    </div>
    <!-- 手机：加载更多 -->
    <div v-if="!loading && isMobile && list.length && list.length < total" class="load-more">
      <el-button round :loading="loadingMore" @click="loadMore">加载更多（还有 {{ total - list.length }} 个）</el-button>
    </div>

    <!-- 批量操作条 -->
    <transition name="batch">
      <div v-if="selectMode" class="batch-bar">
        <span class="bb-count">已选 {{ selectedCount }} 项</span>
        <button type="button" class="bb-btn" @click="toggleSelectAllPage">{{ allPageSelected ? '取消本页' : '全选本页' }}</button>
        <el-dropdown trigger="click" @command="(v) => batchSet('status', v)">
          <button type="button" class="bb-btn">状态<el-icon><ArrowDown /></el-icon></button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-for="s in meta.statuses" :key="s" :command="s">{{ s }}</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-dropdown trigger="click" @command="(v) => batchSet('category', v)">
          <button type="button" class="bb-btn">类目<el-icon><ArrowDown /></el-icon></button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-for="c in categoryOptions" :key="c" :command="c">{{ c }}</el-dropdown-item>
              <el-dropdown-item command="__custom__" divided>自定义…</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-dropdown trigger="click" @command="(v) => batchSet('brand', v)">
          <button type="button" class="bb-btn">品牌<el-icon><ArrowDown /></el-icon></button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-for="b in brandOptions" :key="b" :command="b">{{ b }}</el-dropdown-item>
              <el-dropdown-item command="__custom__" divided>自定义…</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-dropdown trigger="click" @command="(v) => batchSet('tag', v)">
          <button type="button" class="bb-btn">加标签<el-icon><ArrowDown /></el-icon></button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-for="t in tagOptions" :key="t" :command="t">{{ t }}</el-dropdown-item>
              <el-dropdown-item command="__custom__" divided>自定义…</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <button type="button" class="bb-btn" @click="batchDownload">下载</button>
        <button type="button" class="bb-btn danger" @click="batchDelete">移入回收站</button>
        <button type="button" class="bb-btn" @click="exitSelectMode">退出</button>
      </div>
    </transition>

    <!-- 详情弹窗 -->
    <el-dialog
      v-model="detailVisible"
      :title="detail?.name || '素材详情'"
      :width="isMobile ? '100vw' : '880px'"
      :fullscreen="isMobile"
      :before-close="handleBeforeClose"
      destroy-on-close
      class="detail-dialog"
      @opened="tryDetailPlay"
      @closed="onDetailClosed"
    >
      <div v-if="detail" class="detail">
        <div class="media-col">
          <div class="player" @touchstart.passive="onPlayerTouchStart" @touchend="onPlayerTouchEnd">
            <button type="button" class="m-close" aria-label="关闭返回" @click="requestClose">
              <el-icon><Close /></el-icon>
            </button>
            <template v-if="detail.type === 'video'">
              <video
                ref="detailVideo"
                :src="withToken(detailPlayUrl)"
                :poster="detail.posterUrl ? withToken(detail.posterUrl) : undefined"
                controls
                playsinline
                preload="auto"
                class="player-video"
                @volumechange="onDetailVolume"
              />
              <span v-if="detailMuted" class="muted-tip">已静音播放 · 点击喇叭开启声音</span>
            </template>
            <img v-else-if="detail.type === 'image'" :src="withToken(detail.streamUrl)" class="player-img" />
            <audio v-else-if="detail.type === 'audio'" :src="withToken(detail.streamUrl)" controls class="player-audio" />
            <div v-else class="placeholder-doc">文档：{{ detail.name }}</div>
          </div>
          <div v-if="detail.type === 'video' && detail.previewStatus === 'ready'" class="preview-note ready">正在使用兼容预览，下载仍保留原始文件</div>
          <el-alert
            v-else-if="detail.type === 'video' && ['pending', 'processing', ''].includes(detail.previewStatus)"
            class="preview-alert"
            type="info"
            :closable="false"
            show-icon
            title="正在检测或生成兼容预览；完成后会自动切换"
          />
          <el-alert
            v-else-if="detail.type === 'video' && detail.previewStatus === 'failed'"
            class="preview-alert"
            type="warning"
            :closable="false"
            show-icon
            :title="`兼容预览未生成，可尝试播放原文件${isAdmin ? '或重新生成' : ''}`"
          >
            <el-button v-if="isAdmin" size="small" @click="retryPreview">重新生成</el-button>
          </el-alert>
          <div class="detail-nav">
            <button type="button" class="nav-btn edge" :disabled="!hasPrev || switching" title="第一个（Home）" @click="jumpTo('first')">
              <el-icon><DArrowLeft /></el-icon>
            </button>
            <button type="button" class="nav-btn prev" :disabled="!hasPrev || switching" @click="switchDetail(-1)">
              <el-icon><ArrowLeft /></el-icon>
              <span>上一个</span>
            </button>
            <span class="nav-pos">{{ detailPos }} / {{ detailTotal }}</span>
            <button type="button" class="nav-btn next" :disabled="!hasNext || switching" @click="switchDetail(1)">
              <span>下一个</span>
              <el-icon><ArrowRight /></el-icon>
            </button>
            <button type="button" class="nav-btn edge" :disabled="!hasNext || switching" title="最后一个（End）" @click="jumpTo('last')">
              <el-icon><DArrowRight /></el-icon>
            </button>
          </div>
        </div>
        <div class="info">
          <el-descriptions :column="1" size="small" border>
            <el-descriptions-item label="ID">{{ detail.id }}</el-descriptions-item>
            <el-descriptions-item label="类型">{{ typeLabel(detail.type) }}</el-descriptions-item>
            <el-descriptions-item label="时长">{{ detail.duration ? fmtDuration(detail.duration) : '—' }}</el-descriptions-item>
            <el-descriptions-item label="分辨率">{{ detail.width && detail.height ? `${detail.width} × ${detail.height}` : '—' }}</el-descriptions-item>
            <el-descriptions-item label="大小">{{ detail.sizeText }}</el-descriptions-item>
            <el-descriptions-item label="来源">{{ detail.source === 'upload' ? '上传入库' : '目录扫描' }}</el-descriptions-item>
            <el-descriptions-item label="入库时间">{{ detail.createdAt }}</el-descriptions-item>
            <el-descriptions-item label="最近更新">{{ detail.updatedAt }}</el-descriptions-item>
          </el-descriptions>

          <el-form label-width="70px" class="meta-form">
            <el-form-item label="名称">
              <el-input v-model="detail.name" :disabled="!isAdmin" placeholder="素材名称" />
            </el-form-item>
            <el-form-item label="所属库">
              <el-select v-model="detail.library" :disabled="!isAdmin" class="w-full">
                <el-option label="成片" value="final" />
                <el-option label="素材" value="raw" />
              </el-select>
            </el-form-item>
            <el-form-item label="状态">
              <el-select v-model="detail.status" class="w-full">
                <el-option v-for="s in meta.statuses" :key="s" :label="s" :value="s" />
              </el-select>
            </el-form-item>
            <el-form-item label="类目">
              <el-select v-model="detail.category" filterable allow-create default-first-option clearable placeholder="选择或输入类目" class="w-full">
                <el-option v-for="c in categoryOptions" :key="c" :label="c" :value="c" />
              </el-select>
            </el-form-item>
            <el-form-item label="品牌">
              <el-select v-model="detail.brand" filterable allow-create default-first-option clearable placeholder="选择或输入品牌" class="w-full">
                <el-option v-for="b in brandOptions" :key="b" :label="b" :value="b" />
              </el-select>
            </el-form-item>
            <el-form-item label="作者">
              <el-input v-model="detail.author" placeholder="作者" />
            </el-form-item>
            <el-form-item label="标签">
              <el-select v-model="detail.tags" multiple filterable allow-create default-first-option class="w-full" placeholder="添加标签">
                <el-option v-for="t in tagOptions" :key="t" :label="t" :value="t" />
              </el-select>
            </el-form-item>
            <el-form-item label="备注">
              <el-input v-model="detail.note" type="textarea" :rows="2" />
            </el-form-item>
          </el-form>

          <div class="actions-wrap">
            <div class="actions">
              <el-dropdown split-button type="primary" :disabled="saving" @click="saveDetail(false)" @command="onSaveCmd">
                {{ saving ? '保存中…' : '保存信息' }}
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="next">保存并下一个</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
              <el-button @click="downloadDetail"><el-icon><Download /></el-icon> 下载</el-button>
              <el-dropdown @command="onMore">
                <el-button>更多<el-icon class="el-icon--right"><ArrowDown /></el-icon></el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="copy">复制路径</el-dropdown-item>
                    <el-dropdown-item v-if="isAdmin" command="folder">在服务器上打开所在文件夹</el-dropdown-item>
                    <el-dropdown-item command="delete" divided>移入回收站</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
            <div v-if="dirty" class="dirty-tip"><span class="dirty-dot"></span>有未保存的修改</div>
          </div>

          <div class="comments">
            <div class="cm-title">批注（{{ detail.comments?.length || 0 }}）</div>
            <div v-for="c in detail.comments" :key="c.id" class="cm-item">
              <span class="cm-author">{{ c.author }}</span>
              <button v-if="c.time_offset" type="button" class="cm-time" title="跳转到该时间点" @click="seekTo(c.time_offset)">
                {{ fmtDuration(c.time_offset) }}
              </button>
              <div class="cm-content">{{ c.content }}</div>
            </div>
            <div class="cm-add">
              <el-input v-model="commentText" :placeholder="detail.type === 'video' ? '添加批注（自动记录当前播放时间）' : '添加批注'" @keyup.enter="addComment" />
              <el-button size="small" type="primary" @click="addComment">批注</el-button>
            </div>
          </div>
        </div>
      </div>
    </el-dialog>

    <!-- 回收站弹窗 -->
    <el-dialog v-model="trashVisible" title="回收站" :width="isMobile ? '94vw' : '700px'">
      <div class="trash-tip">{{ trashRetentionDays ? `删除的素材保留 ${trashRetentionDays} 天，到期自动彻底删除；期间可还原。` : '回收站已设为永久保留，不会自动彻底删除磁盘文件。' }}</div>
      <div v-if="trashLoading" class="trash-empty">加载中…</div>
      <el-empty v-else-if="!trashItems.length" description="回收站是空的" :image-size="70" />
      <div v-else class="trash-list">
        <div v-for="t in trashItems" :key="t.id" class="trash-item">
          <div class="trash-thumb">
            <img v-if="t.posterUrl" :src="withToken(t.posterUrl)" alt="" />
            <el-icon v-else><VideoCamera /></el-icon>
          </div>
          <div class="trash-info">
            <div class="trash-name" :title="t.name">{{ t.name }}</div>
            <div class="trash-sub">ID {{ t.id }} · {{ t.sizeText }} · 删除于 {{ t.deletedAt }} · <b>{{ t.daysLeft === null ? '永久保留' : `剩余 ${t.daysLeft} 天` }}</b></div>
          </div>
          <div class="trash-ops">
            <el-button size="small" type="primary" plain @click="restoreTrash(t)">还原</el-button>
            <el-button v-if="isAdmin" size="small" plain class="danger-btn" @click="purgeTrash(t)">彻底删除</el-button>
          </div>
        </div>
      </div>
    </el-dialog>

    <!-- 手机端筛选面板（底部弹出）：排序 / 类目 / 品牌 / 多选状态 / 多选标签 -->
    <transition name="sheet">
      <div v-if="filterSheet" class="sheet-mask" @click.self="filterSheet = false">
        <div class="sheet-panel">
          <div class="sheet-grip"></div>
          <div class="sheet-title">筛选与排序</div>
          <div class="sheet-grid">
            <div class="sheet-field span2">
              <label>排序</label>
              <el-select v-model="filters.sort" class="w-full" @change="reload">
                <el-option v-for="s in SORT_OPTIONS" :key="s.value" :label="s.label" :value="s.value" />
              </el-select>
            </div>
            <div class="sheet-field">
              <label>类目</label>
              <el-select v-model="filters.category" placeholder="全部" clearable filterable allow-create default-first-option class="w-full" @change="reload">
                <el-option v-for="c in categoryOptions" :key="c" :label="c" :value="c" />
              </el-select>
            </div>
            <div class="sheet-field">
              <label>品牌</label>
              <el-select v-model="filters.brand" placeholder="全部" clearable filterable allow-create default-first-option class="w-full" @change="reload">
                <el-option v-for="b in brandOptions" :key="b" :label="b" :value="b" />
              </el-select>
            </div>
            <div class="sheet-field span2">
              <label>状态</label>
              <el-select v-model="statusSelectValue" placeholder="全部" class="w-full status-filter" popper-class="status-dropdown" @change="onStatusSelectChange">
                <el-option label="全部" value="">
                  <span class="sf-opt"><span class="sf-label">全部</span><span class="sf-count">{{ stats.total || 0 }}</span></span>
                </el-option>
                <el-option v-for="o in statusOptions" :key="o.key" :label="o.label" :value="o.key">
                  <span class="sf-opt"><span class="sf-label">{{ o.label }}</span><span class="sf-count">{{ o.count }}</span></span>
                </el-option>
                <el-option label="★ 收藏" value="__fav__">
                  <span class="sf-opt"><span class="sf-label">★ 收藏</span><span class="sf-count">{{ stats.favorite || 0 }}</span></span>
                </el-option>
              </el-select>
            </div>
            <div class="sheet-field span2">
              <label>标签（可多选）</label>
              <el-select v-model="filters.tag" placeholder="全部" multiple collapse-tags collapse-tags-tooltip clearable filterable allow-create default-first-option class="w-full" @change="reload">
                <el-option v-for="t in tagOptions" :key="t" :label="t" :value="t" />
              </el-select>
            </div>
          </div>
          <div class="sheet-actions">
            <el-button @click="resetAll">重置</el-button>
            <el-button type="primary" @click="filterSheet = false">完成</el-button>
          </div>
        </div>
      </div>
    </transition>

    <!-- 上传队列面板 -->
    <div v-if="uploadPanelOpen && uploadQueue.length" class="upload-panel">
      <div class="up-head">
        <span>上传队列 · {{ uploadDoneCount }}/{{ uploadQueue.length }}</span>
        <button type="button" class="up-close" :disabled="uploadingCount > 0" :title="uploadingCount > 0 ? '上传完成后可关闭' : '关闭'" @click="closeUploadPanel">
          <el-icon><Close /></el-icon>
        </button>
      </div>
      <div class="up-list">
        <div v-for="t in uploadQueue" :key="t.uid" class="up-item">
          <div class="up-row">
            <span class="up-name" :title="t.name">{{ t.name }}</span>
            <span class="up-state" :class="t.status">{{ stateText(t) }}</span>
          </div>
          <el-progress
            :percentage="t.progress"
            :stroke-width="4"
            :show-text="false"
            :status="t.status === 'error' || t.status === 'skip' ? 'exception' : t.status === 'done' ? 'success' : undefined"
          />
          <div v-if="t.error" class="up-err">{{ t.error }}</div>
        </div>
      </div>
    </div>

    <!-- 整页拖拽上传遮罩 -->
    <transition name="fade">
      <div v-if="dragOver" class="drop-mask">
        <div class="drop-inner">
          <el-icon :size="46"><UploadFilled /></el-icon>
          <div class="drop-title">松开即可上传到{{ pageTitle }}</div>
          <div class="drop-sub">{{ dragCount ? `共 ${dragCount} 个文件` : '支持视频 / 图片 / 音频 / 文档' }}</div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import client from '../api/client';
import MaterialCard from '../components/MaterialCard.vue';
import { useIsMobile } from '../composables/useMobile';
import { STATUS_LIST, statusTone } from '../utils/status';
import { loadStatusFilters, orderedVisibleOptions, statusFilterState } from '../utils/statusFilters';
import { loadFilterLists, mergeListOptions } from '../utils/filterLists';
import { fmtDuration, fmtRelative } from '../utils/format';
import { withToken } from '../utils/media';

const route = useRoute();
const router = useRouter();
const isMobile = useIsMobile();
const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
const isAdmin = computed(() => currentUser.role === 'admin');

const SORT_OPTIONS = [
  { label: '最新优先', value: 'newest' },
  { label: '最近更新', value: 'updated' },
  { label: '名称 A→Z', value: 'name' },
  { label: '名称 Z→A', value: 'name_desc' },
  { label: '大小从大到小', value: 'size' },
  { label: '时长从长到短', value: 'duration' },
  { label: '分辨率从高到低', value: 'res' },
];

const pageTitle = computed(() => route.meta.title || '素材库');

const filters = reactive({
  type: '', library: route.meta.library || '', category: '', brand: '',
  statusKey: '', tag: [], search: '', sort: 'newest', favorite: false,
});
const meta = ref({ categories: [], brands: [], statuses: STATUS_LIST, authors: [], tags: [] });
// 下拉选项：筛选设置里维护的选项在前，素材中已有的值自动追加
const categoryOptions = computed(() => mergeListOptions('category', meta.value.categories));
const brandOptions = computed(() => mergeListOptions('brand', meta.value.brands));
const tagOptions = computed(() => mergeListOptions('tag', meta.value.tags));
const stats = ref({ total: 0, favorite: 0, groups: {} });
const list = ref([]);
const total = ref(0);
const page = ref(1);
const listStartPage = ref(1);
const pageSize = computed(() => (isMobile.value ? 24 : 60));
const loading = ref(false);
const loadingMore = ref(false);
const filterSheet = ref(false);

// 视图模式（桌面网格/列表，记忆到 localStorage；手机仅网格）
const viewMode = ref(localStorage.getItem('lv_view') === 'list' ? 'list' : 'grid');
const effectiveView = computed(() => (isMobile.value ? 'grid' : viewMode.value));
function setView(v) {
  viewMode.value = v;
  localStorage.setItem('lv_view', v);
}

// ---------- 多选批量 ----------
const selectMode = ref(false);
const selectedIds = ref(new Set());
const selectedCount = computed(() => selectedIds.value.size);
function isSelected(id) { return selectedIds.value.has(id); }
function toggleSelect(item) {
  const s = new Set(selectedIds.value);
  if (s.has(item.id)) s.delete(item.id); else s.add(item.id);
  selectedIds.value = s;
}
function enterSelectMode() { selectMode.value = true; }
function exitSelectMode() { selectMode.value = false; selectedIds.value = new Set(); }
function onCardLongPress(item) {
  if (selectMode.value) return;
  selectMode.value = true;
  selectedIds.value = new Set([item.id]);
}
const allPageSelected = computed(() => list.value.length > 0 && list.value.every((i) => selectedIds.value.has(i.id)));
function toggleSelectAllPage() {
  const s = new Set(selectedIds.value);
  if (allPageSelected.value) list.value.forEach((i) => s.delete(i.id));
  else list.value.forEach((i) => s.add(i.id));
  selectedIds.value = s;
}

async function runBatch(action, value) {
  if (!selectedCount.value) { ElMessage.warning('请先选择素材'); return; }
  const ids = [...selectedIds.value];
  const res = await client.post('/materials/batch', { ids, action, value });
  ElMessage.success(res.message || '已处理');
  if (action === 'delete') exitSelectMode();
  loadMeta(); loadStats(); reload();
}
function batchSet(kind, value) {
  if (!value) return;
  if (value === '__custom__') { askCustom(kind); return; }
  if (kind === 'tag') runBatch('addTag', value);
  else runBatch(kind, value);
}
async function askCustom(kind) {
  const names = { category: '类目', brand: '品牌', tag: '标签' };
  let value;
  try {
    const r = await ElMessageBox.prompt(`输入要设置为的${names[kind]}名称`, `自定义${names[kind]}`, {
      confirmButtonText: '确定', cancelButtonText: '取消',
      inputValidator: (v) => !!(v && v.trim()) || '不能为空',
    });
    value = r.value.trim();
  } catch { return; }
  runBatch(kind === 'tag' ? 'addTag' : kind, value);
}
function batchDownload() {
  const items = list.value.filter((i) => selectedIds.value.has(i.id));
  if (!items.length) { ElMessage.warning('请先选择素材'); return; }
  items.forEach((it, idx) => {
    setTimeout(() => {
      const a = document.createElement('a');
      a.href = withToken(it.streamUrl);
      a.download = it.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, idx * 350);
  });
  ElMessage.success(`开始下载 ${items.length} 个素材`);
}
async function batchDelete() {
  const n = selectedCount.value;
  if (!n) { ElMessage.warning('请先选择素材'); return; }
  try {
    await ElMessageBox.confirm(`已选的 ${n} 个素材将移入回收站，可在保留期内还原。`, '移入回收站', {
      type: 'warning', confirmButtonText: '移入回收站', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger',
    });
  } catch { return; }
  runBatch('delete', '');
}

// ---------- 状态筛选下拉（选项来自「筛选设置」，带数量） ----------
const statusOptions = computed(() => {
  const by = stats.value.byStatus || {};
  return orderedVisibleOptions().map((o) => ({
    ...o,
    count: o.statuses.reduce((sum, s) => sum + (by[s] || 0), 0),
  }));
});
const activeStatusOption = computed(() => statusOptions.value.find((o) => o.key === filters.statusKey) || null);
const activeStatuses = computed(() => (activeStatusOption.value ? activeStatusOption.value.statuses : []));
const statusSelectValue = computed({
  get() {
    if (filters.favorite) return '__fav__';
    return filters.statusKey;
  },
  set(v) {
    if (v === '__fav__') {
      filters.favorite = true;
      filters.statusKey = '';
      return;
    }
    filters.favorite = false;
    filters.statusKey = v || '';
  },
});
function onStatusSelectChange() {
  reload();
}
// 偏好变更导致当前选中的筛选项被隐藏/删除时，回退到「全部」
watch(
  () => statusOptions.value.map((o) => o.key).join(','),
  () => {
    if (filters.statusKey && !statusOptions.value.some((o) => o.key === filters.statusKey)) {
      filters.statusKey = '';
      reload();
    }
  }
);

// ---------- 筛选 chips ----------
const chips = computed(() => {
  const out = [];
  if (filters.type) out.push({ key: 'type', label: `类型：${typeLabel(filters.type)}`, rm: () => { filters.type = ''; reload(); } });
  if (filters.category) out.push({ key: 'category', label: `类目：${filters.category}`, rm: () => { filters.category = ''; reload(); } });
  if (filters.brand) out.push({ key: 'brand', label: `品牌：${filters.brand}`, rm: () => { filters.brand = ''; reload(); } });
  if (filters.statusKey) {
    const o = activeStatusOption.value;
    out.push({ key: 'status', label: `状态：${o ? o.label : filters.statusKey}`, rm: () => { filters.statusKey = ''; reload(); } });
  }
  if (filters.tag.length) out.push({ key: 'tag', label: `标签：${filters.tag.join('、')}`, rm: () => { filters.tag = []; reload(); } });
  if (filters.favorite) out.push({ key: 'fav', label: '★ 仅看收藏', rm: () => { filters.favorite = false; reload(); } });
  if (filters.sort !== 'newest') {
    const s = SORT_OPTIONS.find((o) => o.value === filters.sort);
    out.push({ key: 'sort', label: `排序：${s?.label || filters.sort}`, rm: () => { filters.sort = 'newest'; reload(); } });
  }
  if (filters.search) out.push({ key: 'q', label: `搜索：${filters.search}`, rm: () => { filters.search = ''; reload(); } });
  return out;
});
const activeFilterCount = computed(() => chips.value.filter((c) => c.key !== 'q').length);
const hasAnyFilter = computed(() => chips.value.length > 0);
const emptyText = computed(() => (hasAnyFilter.value ? '没有符合当前筛选的素材' : '暂无素材，可点击右上角上传或重新扫描目录'));

function resetAll() {
  filters.type = '';
  filters.category = '';
  filters.brand = '';
  filters.statusKey = '';
  filters.tag = [];
  filters.favorite = false;
  filters.search = '';
  filters.sort = 'newest';
  clearTimeout(searchTimer);
  reload();
}

// ---------- 搜索防抖 ----------
let searchTimer = null;
function onSearchInput() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => reload(), 300);
}
function onSearchEnter() {
  clearTimeout(searchTimer);
  reload();
}
function onSearchClear() {
  clearTimeout(searchTimer);
  reload();
}
onBeforeUnmount(() => clearTimeout(searchTimer));

// ---------- URL 同步 ----------
let syncGuard = false;
function parseHashQuery() {
  const hash = window.location.hash || '';
  const qi = hash.indexOf('?');
  const out = {};
  if (qi === -1) return out;
  const sp = new URLSearchParams(hash.slice(qi + 1));
  for (const [k, v] of sp.entries()) out[k] = v;
  return out;
}
function applyQueryToFilters(q) {
  filters.type = q.type || '';
  filters.category = q.category || '';
  filters.brand = q.brand || '';
  // 新链接用 sf=<筛选项key>；兼容旧的 status=<真实状态列表> 链接
  filters.statusKey = '';
  if (q.sf) {
    filters.statusKey = q.sf;
  } else if (q.status) {
    const want = q.status.split(',').filter(Boolean).sort().join(',');
    const hit = statusFilterState.options.find((o) => [...o.statuses].sort().join(',') === want);
    if (hit) filters.statusKey = hit.key;
  }
  filters.tag = q.tag ? q.tag.split(',').filter(Boolean) : [];
  filters.search = q.q || '';
  filters.sort = SORT_OPTIONS.some((o) => o.value === q.sort) ? q.sort : 'newest';
  filters.favorite = q.fav === '1' && !filters.statusKey;
  page.value = isMobile.value ? 1 : Math.max(1, Number(q.page) || 1);
  listStartPage.value = page.value;
}
function syncQuery() {
  if (syncGuard) return;
  const q = {};
  if (filters.type) q.type = filters.type;
  if (filters.category) q.category = filters.category;
  if (filters.brand) q.brand = filters.brand;
  if (filters.statusKey && !filters.favorite) q.sf = filters.statusKey;
  if (filters.tag.length) q.tag = filters.tag.join(',');
  if (filters.search) q.q = filters.search;
  if (filters.sort !== 'newest') q.sort = filters.sort;
  if (filters.favorite) q.fav = '1';
  if (page.value > 1) q.page = String(page.value);
  syncGuard = true;
  Promise.resolve(router.replace({ path: route.path, query: q })).finally(() => { syncGuard = false; });
}

// ---------- 数据加载 ----------
function buildParams() {
  return {
    type: filters.type,
    library: filters.library,
    category: filters.category,
    brand: filters.brand,
    status: activeStatuses.value.join(','),
    tag: filters.tag.join(','),
    search: filters.search,
    sort: filters.sort,
    favorite: filters.favorite ? '1' : '',
  };
}
async function loadMeta() {
  meta.value = await client.get('/materials/meta/filters');
}
async function loadStats() {
  stats.value = await client.get('/materials/stats', { params: { library: filters.library } });
}
async function fetchPage(p, append = false) {
  const res = await client.get('/materials', { params: { ...buildParams(), page: p, pageSize: pageSize.value } });
  total.value = res.total;
  if (append && isMobile.value) {
    const seen = new Set(list.value.map((i) => i.id));
    list.value = [...list.value, ...res.items.filter((i) => !seen.has(i.id))];
    page.value = p;
  } else {
    list.value = res.items;
    page.value = p;
    listStartPage.value = p;
  }
}
async function reload() {
  page.value = 1;
  syncQuery();
  loading.value = !list.value.length;
  try {
    await fetchPage(1, false);
  } finally {
    loading.value = false;
  }
}
async function onPage(p) {
  await fetchPage(p, false);
  syncQuery();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
async function loadMore() {
  if (loadingMore.value || list.value.length >= total.value) return;
  loadingMore.value = true;
  try {
    await fetchPage(page.value + 1, true);
    syncQuery();
  } finally {
    loadingMore.value = false;
  }
}
function refreshAll() {
  loadMeta();
  loadStats();
  reload();
}

watch(() => route.meta.library, (lib, old) => {
  if (old === undefined || old === lib) return;
  suppressHistoryBack = true;
  if (detailVisible.value) detailVisible.value = false;
  exitSelectMode();
  filters.library = lib || '';
  applyQueryToFilters({});
  loadStats();
  loading.value = true;
  fetchPage(1, false).finally(() => { loading.value = false; });
  syncQuery();
  nextTick(() => { suppressHistoryBack = false; });
});

const scanning = ref(false);
const scanJob = ref(null);
let scanTimer = null;
const scanStatusText = computed(() => {
  const job = scanJob.value || {};
  const stage = { running: '正在扫描目录', enriching: '正在补全元数据与图片封面', preview: '正在处理浏览器兼容预览' }[job.status] || '后台任务进行中';
  return `${stage}，页面可继续使用${job.scanned ? ` · 已命中 ${job.scanned} 个文件` : ''}`;
});
async function pollScan() {
  clearTimeout(scanTimer);
  try {
    const res = await client.get('/materials/scan/status');
    const job = res.job || {};
    scanJob.value = job;
    if (['done', 'error'].includes(job.status)) {
      scanning.value = false;
      if (job.status === 'done') {
        ElMessage.success(`后台扫描完成，命中 ${job.scanned || 0} 个文件`);
        refreshAll();
      } else {
        ElMessage.error(job.error || '后台扫描失败');
      }
      return;
    }
    scanning.value = ['running', 'enriching', 'preview'].includes(job.status);
    if (scanning.value) scanTimer = setTimeout(pollScan, 1500);
  } catch {
    scanning.value = false;
  }
}
async function rescan() {
  if (scanning.value) return;
  const res = await client.post('/materials/scan', { library: filters.library });
  scanJob.value = res.job || null;
  scanning.value = true;
  ElMessage.success(res.message || '后台扫描已启动');
  pollScan();
}

// ---------- 上传队列（进度 / 内联报错 / 查重跳过） ----------
const fileInput = ref();
const uploadQueue = ref([]);
const uploadPanelOpen = ref(false);
let uploadUid = 0;
let uploading = false;
const uploadingCount = computed(() => uploadQueue.value.filter((t) => t.status === 'wait' || t.status === 'uploading').length);
const uploadDoneCount = computed(() => uploadQueue.value.filter((t) => t.status === 'done' || t.status === 'error' || t.status === 'skip').length);
function stateText(t) {
  return { wait: '等待', uploading: `${t.progress}%`, done: '完成', error: '失败', skip: '已跳过' }[t.status] || '';
}
function pickUpload() {
  if (!filters.library) { ElMessage.warning('请先进入成片库或素材库视图再上传'); return; }
  fileInput.value?.click();
}
function onUploadChange(e) {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  enqueueUpload(files);
}
async function enqueueUpload(files, customLibrary) {
  const library = customLibrary || filters.library;
  if (!library) { ElMessage.warning('请先进入成片库或素材库视图再上传'); return; }
  if (!files?.length) return;
  for (const f of files) {
    uploadQueue.value.push({ uid: ++uploadUid, name: f.name, size: f.size, progress: 0, status: 'wait', error: '' });
  }
  uploadPanelOpen.value = true;
  if (uploading) return;
  uploading = true;
  try {
    for (let i = 0; i < uploadQueue.value.length; i += 1) {
      const t = uploadQueue.value[i];
      if (t.status !== 'wait') continue;
      t.status = 'uploading';
      const file = files.find((f) => f.name === t.name && f.size === t.size);
      if (!file) { t.status = 'error'; t.error = '文件已失效，请重新选择'; continue; }
      const fd = new FormData();
      fd.append('file', file);
      fd.append('library', library);
      try {
        await client.post('/materials/upload', fd, {
          timeout: 0,
          silent: true,
          onUploadProgress: (ev) => {
            if (ev.total) t.progress = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
          },
        });
        t.progress = 100;
        t.status = 'done';
      } catch (err) {
        const msg = err?.message || '上传失败';
        t.status = msg.includes('已跳过') ? 'skip' : 'error';
        t.error = msg;
      }
    }
  } finally {
    uploading = false;
  }
  const ok = uploadQueue.value.filter((t) => t.status === 'done').length;
  const skip = uploadQueue.value.filter((t) => t.status === 'skip').length;
  const fail = uploadQueue.value.filter((t) => t.status === 'error').length;
  const parts = [`成功 ${ok} 个`];
  if (skip) parts.push(`跳过 ${skip} 个`);
  if (fail) parts.push(`失败 ${fail} 个`);
  const text = `上传结束：${parts.join('，')}`;
  if (fail) ElMessage.warning(text); else ElMessage.success(text);
  refreshAll();
}
function closeUploadPanel() {
  if (uploadingCount.value > 0) return;
  uploadPanelOpen.value = false;
  uploadQueue.value = [];
}

// 整页拖拽上传
const dragOver = ref(false);
const dragCount = ref(0);
let dragDepth = 0;
function hasFiles(e) {
  return Array.from(e.dataTransfer?.types || []).includes('Files');
}
function onDragEnter(e) {
  if (!hasFiles(e)) return;
  dragDepth += 1;
  dragCount.value = e.dataTransfer?.items?.length || 0;
  dragOver.value = true;
}
function onDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dragOver.value = false;
}
function onDrop(e) {
  dragDepth = 0;
  dragOver.value = false;
  const files = Array.from(e.dataTransfer?.files || []);
  if (!files.length) return;
  enqueueUpload(files);
}

// ---------- 详情 ----------
const detailVisible = ref(false);
const detail = ref(null);
const detailVideo = ref(null);
const detailMuted = ref(false);
const saving = ref(false);
const commentText = ref('');
const switching = ref(false);
const currentId = ref(null);
const savedSnapshot = ref('');
let previewTimer = null;
const detailPlayUrl = computed(() => detail.value?.previewUrl || detail.value?.streamUrl || '');

function snapshot(d) {
  if (!d) return '';
  return JSON.stringify([d.name, d.library, d.status, d.category, d.brand, d.author, d.note, d.tags || []]);
}
const dirty = computed(() => (detail.value ? snapshot(detail.value) !== savedSnapshot.value : false));

// 详情内定位与上一个/下一个
const detailIndex = computed(() => list.value.findIndex((i) => i.id === currentId.value));
const detailTotal = computed(() => total.value || list.value.length);
const detailPos = computed(() => (detailIndex.value === -1 ? 0 : (listStartPage.value - 1) * pageSize.value + detailIndex.value + 1));
const hasPrev = computed(() => detailIndex.value > 0 || (detailIndex.value !== -1 && listStartPage.value > 1));
const hasNext = computed(() => detailIndex.value !== -1 && (
  detailIndex.value < list.value.length - 1
  || (listStartPage.value - 1) * pageSize.value + list.value.length < total.value
));

let detailHistoryPushed = false;
let closedByPop = false;
let suppressHistoryBack = false;

function pushDetailHistory() {
  if (detailHistoryPushed) return;
  try {
    history.pushState({ ...history.state, lvDetail: true }, '');
    detailHistoryPushed = true;
  } catch { /* 忽略 */ }
}
function onPopState() {
  if (!detailVisible.value) return;
  closedByPop = true;
  detailHistoryPushed = false;
  detailVisible.value = false;
}

async function openDetail(item) {
  pushDetailHistory();
  await loadDetail(item);
}
async function loadDetail(item) {
  currentId.value = item.id;
  const d = await client.get(`/materials/${item.id}`);
  detail.value = d;
  savedSnapshot.value = snapshot(d);
  detailMuted.value = false;
  commentText.value = '';
  detailVisible.value = true;
  schedulePreviewPoll();
  await nextTick();
  tryDetailPlay();
}
async function confirmDiscard() {
  if (!dirty.value) return true;
  try {
    await ElMessageBox.confirm('当前素材有未保存的修改，继续操作后将丢失。', '未保存的修改', {
      type: 'warning', confirmButtonText: '放弃修改', cancelButtonText: '留在当前',
    });
    return true;
  } catch {
    return false;
  }
}
function requestClose() { detailVisible.value = false; }
async function handleBeforeClose(done) {
  if (!(await confirmDiscard())) return;
  done();
}
function onDetailClosed() {
  clearTimeout(previewTimer);
  detail.value = null;
  currentId.value = null;
  detailMuted.value = false;
  const shouldGoBack = detailHistoryPushed && !closedByPop && !suppressHistoryBack;
  detailHistoryPushed = false;
  closedByPop = false;
  suppressHistoryBack = false;
  if (shouldGoBack) history.back();
}

async function switchDetail(delta, force = false) {
  if (switching.value || !detailVisible.value) return;
  if (!force && !(await confirmDiscard())) return;
  const idx = detailIndex.value;
  if (idx === -1) return;
  switching.value = true;
  try {
    let target = null;
    if (delta < 0) {
      if (idx > 0) {
        target = list.value[idx - 1];
      } else if (listStartPage.value > 1) {
        const prevPage = listStartPage.value - 1;
        const res = await client.get('/materials', { params: { ...buildParams(), page: prevPage, pageSize: pageSize.value } });
        if (isMobile.value) {
          list.value = [...res.items, ...list.value];
          listStartPage.value = prevPage;
        } else {
          list.value = res.items;
          page.value = prevPage;
          listStartPage.value = prevPage;
        }
        syncQuery();
        target = list.value[res.items.length - 1];
      }
    } else if (idx < list.value.length - 1) {
      target = list.value[idx + 1];
    } else {
      const endAbs = (listStartPage.value - 1) * pageSize.value + list.value.length;
      if (endAbs < total.value) {
        const nextPage = listStartPage.value + Math.ceil(list.value.length / pageSize.value);
        const res = await client.get('/materials', { params: { ...buildParams(), page: nextPage, pageSize: pageSize.value } });
        if (isMobile.value) {
          const seen = new Set(list.value.map((i) => i.id));
          list.value = [...list.value, ...res.items.filter((i) => !seen.has(i.id))];
          page.value = nextPage;
        } else {
          list.value = res.items;
          page.value = nextPage;
          listStartPage.value = nextPage;
        }
        syncQuery();
        target = list.value[detailIndex.value + 1] || null;
      }
    }
    if (target) await loadDetail(target);
  } finally {
    switching.value = false;
  }
}

async function jumpTo(edge) {
  if (switching.value || !detailVisible.value) return;
  if (!(await confirmDiscard())) return;
  switching.value = true;
  try {
    const lastPage = Math.max(1, Math.ceil(total.value / pageSize.value));
    if (edge === 'first') {
      if (listStartPage.value === 1 && detailIndex.value === 0) return;
      const res = await client.get('/materials', { params: { ...buildParams(), page: 1, pageSize: pageSize.value } });
      list.value = res.items;
      page.value = 1;
      listStartPage.value = 1;
      syncQuery();
      if (list.value[0]) await loadDetail(list.value[0]);
    } else {
      if (detailIndex.value === list.value.length - 1 && (listStartPage.value - 1) * pageSize.value + list.value.length >= total.value) return;
      const res = await client.get('/materials', { params: { ...buildParams(), page: lastPage, pageSize: pageSize.value } });
      list.value = res.items;
      page.value = lastPage;
      listStartPage.value = lastPage;
      syncQuery();
      if (list.value.length) await loadDetail(list.value[list.value.length - 1]);
    }
  } finally {
    switching.value = false;
  }
}

// 键盘：←→ 切换，Home/End 首尾（输入框内不拦截）
function onDetailKeydown(e) {
  if (!detailVisible.value) return;
  const tag = (e.target?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
  if (e.key === 'ArrowLeft') switchDetail(-1);
  else if (e.key === 'ArrowRight') switchDetail(1);
  else if (e.key === 'Home') { e.preventDefault(); jumpTo('first'); }
  else if (e.key === 'End') { e.preventDefault(); jumpTo('last'); }
}

// 手机：在播放器区域左右滑动切换（底部 64px 控制条区域不触发）
let touchStart = null;
function onPlayerTouchStart(e) {
  if (!isMobile.value || !e.touches?.length) return;
  const t = e.touches[0];
  touchStart = { x: t.clientX, y: t.clientY, bottomInset: e.currentTarget.clientHeight - (t.clientY - e.currentTarget.getBoundingClientRect().top) };
}
function onPlayerTouchEnd(e) {
  if (!touchStart || !isMobile.value || !e.changedTouches?.length) return;
  if (touchStart.bottomInset < 64) { touchStart = null; return; }
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStart.x;
  const dy = t.clientY - touchStart.y;
  touchStart = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) switchDetail(dx < 0 ? 1 : -1);
}

function schedulePreviewPoll() {
  clearTimeout(previewTimer);
  const d = detail.value;
  if (!detailVisible.value || d?.type !== 'video' || ['ready', 'not_required', 'failed'].includes(d.previewStatus)) return;
  previewTimer = setTimeout(refreshPreviewStatus, 4000);
}
async function refreshPreviewStatus() {
  if (!detail.value || !detailVisible.value) return;
  try {
    const fresh = await client.get(`/materials/${detail.value.id}`);
    const wasReady = detail.value.previewStatus === 'ready';
    for (const key of ['previewUrl', 'previewStatus', 'previewError', 'videoCodec', 'audioCodec', 'posterUrl']) {
      detail.value[key] = fresh[key];
    }
    if (!wasReady && fresh.previewStatus === 'ready') nextTick(tryDetailPlay);
  } catch { /* 详情轮询失败时保留当前播放 */ }
  schedulePreviewPoll();
}
async function retryPreview() {
  if (!detail.value) return;
  await client.post(`/materials/${detail.value.id}/preview`);
  detail.value.previewStatus = 'processing';
  detail.value.previewError = '';
  ElMessage.success('已在后台重新生成兼容预览');
  schedulePreviewPoll();
}

// 播放：优先有声自动播放；被自动播放策略拦截时静音兜底，避免停在黑屏
async function tryDetailPlay() {
  const v = detailVideo.value;
  if (!v) return;
  detailMuted.value = false;
  v.muted = false;
  v.volume = 1;
  try {
    await v.play();
  } catch {
    v.muted = true;
    detailMuted.value = true;
    v.play().catch(() => {});
  }
}
function onDetailVolume() {
  const v = detailVideo.value;
  if (v && !v.muted) detailMuted.value = false;
}

async function onSaveCmd(cmd) {
  if (cmd === 'next') await saveDetail(true);
}
async function saveDetail(goNext = false) {
  if (saving.value || !detail.value) return;
  saving.value = true;
  const d = detail.value;
  try {
    const res = await client.put(`/materials/${d.id}`, {
      name: d.name, category: d.category, brand: d.brand, status: d.status,
      author: d.author, note: d.note, tags: d.tags, library: d.library,
    });
    ElMessage.success(res?.message || '已保存');
    const fresh = await client.get(`/materials/${d.id}`);
    detail.value = fresh;
    savedSnapshot.value = snapshot(fresh);
    schedulePreviewPoll();
    loadMeta();
    loadStats();
    reload();
  } finally {
    saving.value = false;
  }
  if (goNext && detailVisible.value) await switchDetail(1, true);
}

function downloadDetail() {
  const d = detail.value;
  if (!d) return;
  const a = document.createElement('a');
  a.href = withToken(d.streamUrl);
  a.download = d.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// 复制素材本机完整路径，到剪映“导入”框粘贴即可选用
async function copyPath() {
  const res = await client.get(`/materials/${detail.value.id}/path`);
  try {
    await navigator.clipboard.writeText(res.path);
    ElMessage.success('路径已复制，可到剪映导入框粘贴');
  } catch {
    ElMessage.warning('自动复制失败，路径：' + res.path);
  }
}
async function openFolder() {
  const res = await client.post(`/materials/${detail.value.id}/open-folder`);
  ElMessage.success(res?.message || '已在服务器上打开所在文件夹');
}
function onMore(command) {
  if (command === 'copy') copyPath();
  else if (command === 'folder') openFolder();
  else if (command === 'delete') deleteDetail();
}
async function deleteDetail() {
  const d = detail.value;
  try {
    await ElMessageBox.confirm(
      '删除后将移入回收站，在管理员设置的保留期内可还原。确认删除？',
      '移入回收站',
      { type: 'warning', confirmButtonText: '移入回收站', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' }
    );
  } catch { return; }
  const res = await client.delete(`/materials/${d.id}`);
  ElMessage.success(res?.message || '已移入回收站');
  savedSnapshot.value = snapshot(detail.value);
  detailVisible.value = false;
  refreshAll();
}

function seekTo(sec) {
  const v = detailVideo.value;
  if (!v) return;
  v.currentTime = sec;
  v.play().catch(() => {});
  v.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
async function addComment() {
  const text = commentText.value.trim();
  if (!text || !detail.value) return;
  const timeOffset = detail.value.type === 'video' ? Math.round(detailVideo.value?.currentTime || 0) : 0;
  await client.post(`/materials/${detail.value.id}/comments`, { content: text, timeOffset });
  commentText.value = '';
  const fresh = await client.get(`/materials/${detail.value.id}`);
  if (detail.value) detail.value.comments = fresh.comments;
  ElMessage.success(timeOffset ? `已添加批注（${fmtDuration(timeOffset)}）` : '已添加批注');
}

// 收藏 / 卡片右键快捷改状态
async function toggleFavorite(item) {
  const res = await client.post(`/materials/${item.id}/favorite`);
  item.favorite = res.favorite;
  ElMessage.success(res.message);
  if (detail.value && detail.value.id === item.id) detail.value.favorite = res.favorite;
  loadStats();
}
async function onCardStatus({ item, status }) {
  await client.put(`/materials/${item.id}`, { status });
  item.status = status;
  ElMessage.success('状态已更新');
  if (detail.value && detail.value.id === item.id) {
    const before = snapshot(detail.value);
    detail.value.status = status;
    if (before === savedSnapshot.value) savedSnapshot.value = snapshot(detail.value);
  }
  loadStats();
  if (filters.statusKey) reload();
}

// ---------- 回收站 ----------
const trashVisible = ref(false);
const trashLoading = ref(false);
const trashItems = ref([]);
const trashRetentionDays = ref(7);
async function openTrash() {
  trashVisible.value = true;
  trashLoading.value = true;
  try {
    const res = await client.get('/materials/trash');
    trashItems.value = res.items || [];
    trashRetentionDays.value = res.retentionDays ?? 7;
  } finally {
    trashLoading.value = false;
  }
}
async function restoreTrash(t) {
  await client.post(`/materials/trash/${t.id}/restore`);
  ElMessage.success('已还原');
  openTrash();
  refreshAll();
}
async function purgeTrash(t) {
  try {
    await ElMessageBox.confirm(`彻底删除「${t.name}」后将无法恢复，同时会删除磁盘文件。`, '彻底删除', {
      type: 'warning', confirmButtonText: '彻底删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger',
    });
  } catch { return; }
  await client.delete(`/materials/trash/${t.id}`);
  ElMessage.success('已彻底删除');
  openTrash();
  refreshAll();
}

function typeLabel(t) { return ({ video: '视频', image: '图片', audio: '音频', doc: '文档' }[t] || t); }

onMounted(() => {
  applyQueryToFilters(parseHashQuery());
  window.addEventListener('popstate', onPopState);
  window.addEventListener('keydown', onDetailKeydown);
  loadMeta();
  loadStats();
  loadStatusFilters();
  loadFilterLists();
  if (isAdmin.value) pollScan();
  loading.value = true;
  fetchPage(page.value || 1, false).finally(() => { loading.value = false; });
});
onBeforeUnmount(() => {
  clearTimeout(scanTimer);
  clearTimeout(previewTimer);
  window.removeEventListener('popstate', onPopState);
  window.removeEventListener('keydown', onDetailKeydown);
});
</script>

<style scoped>
.library { padding: 22px 32px 110px; }
.scan-alert { margin-bottom: 12px; border-radius: 12px; }
.preview-alert { margin-top: 8px; border-radius: 10px; }
.preview-note { margin-top: 8px; font-size: 11.5px; color: var(--app-text-3); }
.preview-note.ready { color: #248a3d; }

/* 标题区 */
.lib-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.lib-title { font-size: 22px; font-weight: 700; letter-spacing: -0.01em; color: var(--app-text); }
.lib-count { font-size: 13px; font-weight: 500; color: var(--app-text-3); margin-left: 6px; }
.head-actions { display: flex; align-items: center; gap: 4px; }
.head-btn { color: var(--app-text-2); padding: 6px 10px; height: 32px; border-radius: 10px; }
.head-btn:hover { background: var(--app-fill); color: var(--app-text); }
.view-toggle { display: inline-flex; background: var(--app-fill); border-radius: 10px; padding: 3px; margin-left: 6px; }
.view-toggle button {
  width: 30px; height: 26px; border: 0; border-radius: 8px; background: transparent; color: var(--app-text-2);
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background 0.18s, color 0.18s, box-shadow 0.18s;
}
.view-toggle button.on { background: var(--app-card); color: #0071e3; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12); }

/* 筛选栏 */
.filter-bar { display: flex; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-bottom: 12px; }
.filter-bar .left, .filter-bar .right { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.w-140 { width: 140px; }
.w-160 { width: 160px; }
.w-170 { width: 180px; }
.w-190 { width: 190px; }
.w-240 { width: 250px; }
.w-full { width: 100%; }

/* 状态下拉：选项文字左、数量右 */
.sf-opt { display: flex; align-items: center; justify-content: space-between; gap: 20px; width: 100%; }
.sf-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sf-count { flex-shrink: 0; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--app-text-3); }
.status-filter :deep(.el-select-dropdown__item .sf-opt) { width: 100%; }

/* 类型分段控件 */
.type-group { background: var(--app-fill); padding: 3px; border-radius: 12px; }
.type-group :deep(.el-radio-button__inner) {
  border: 1px solid transparent; background: transparent; box-shadow: none;
  border-radius: 9px; color: var(--app-text-2); font-size: 13px; padding: 7px 14px;
}
.type-group :deep(.el-radio-button__original-radio:checked + .el-radio-button__inner) {
  background: var(--app-card); color: #0071e3; font-weight: 500; border-color: transparent;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);
}

/* 筛选 chips */
.chips-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
.fchip {
  display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 6px 0 11px;
  border-radius: 999px; background: rgba(0, 113, 227, 0.1); color: #0071e3; font-size: 12px; font-weight: 500;
}
.fchip button {
  display: inline-flex; align-items: center; justify-content: center;
  width: 18px; height: 18px; padding: 0; border: 0; border-radius: 999px;
  background: transparent; color: inherit; cursor: pointer; opacity: 0.75;
}
.fchip button:hover { background: rgba(0, 113, 227, 0.18); opacity: 1; }
.fchip button .el-icon { font-size: 12px; }
.fchip-clear { border: 0; background: transparent; color: var(--app-text-3); font-size: 12px; cursor: pointer; padding: 4px 6px; border-radius: 8px; }
.fchip-clear:hover { color: #0071e3; background: var(--app-fill); }

/* 网格 */
.grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 20px; }
.grid :deep(.el-dropdown) { display: block; width: 100%; }
.empty-box { padding: 50px 0; }

/* 骨架屏 */
.sk-card { border-radius: 18px; background: var(--app-card); border: 1px solid var(--app-card-border); overflow: hidden; padding-bottom: 14px; }
.sk-cover { aspect-ratio: 9 / 16; border-radius: 0; }
.sk-line { height: 12px; margin: 12px 14px 0; }
.sk-line.short { width: 55%; margin-top: 8px; }

/* 列表视图 */
.list-view { background: var(--app-card); border: 1px solid var(--app-card-border); border-radius: 18px; box-shadow: var(--app-shadow); overflow: hidden; }
.lv-head, .lv-row {
  display: grid; grid-template-columns: 36px minmax(220px, 2.2fr) 132px 100px 100px 84px 42px;
  align-items: center; gap: 10px; padding: 0 16px;
}
.lv-head { height: 40px; font-size: 12px; font-weight: 600; color: var(--app-text-3); background: var(--app-fill); border-bottom: 1px solid var(--app-sep); }
.lv-row { min-height: 66px; border-bottom: 1px solid var(--app-sep); cursor: pointer; transition: background 0.15s; }
.lv-row:last-child { border-bottom: 0; }
.lv-row:hover { background: var(--app-fill); }
.lv-row.selected { background: rgba(0, 113, 227, 0.08); }
.lv-row .c-name { display: flex; align-items: center; gap: 12px; min-width: 0; }
.lv-thumb { position: relative; flex: 0 0 auto; width: 44px; height: 60px; border-radius: 8px; overflow: hidden; background: var(--app-fill); display: flex; align-items: center; justify-content: center; color: var(--app-text-3); }
.lv-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.lv-dur { position: absolute; right: 2px; bottom: 2px; font-size: 10px; color: #fff; background: rgba(0, 0, 0, 0.55); padding: 0 4px; border-radius: 4px; line-height: 1.4; }
.lv-text { min-width: 0; }
.lv-title { font-size: 13.5px; font-weight: 500; color: var(--app-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lv-sub { font-size: 12px; color: var(--app-text-3); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lv-status { display: inline-block; max-width: 100%; padding: 2px 8px; border-radius: 8px; font-size: 11px; color: #fff; background: var(--tone, #636366); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; vertical-align: middle; }
.lv-status.tone-hot { background: linear-gradient(135deg, #ffd60a, #ff9f0a); color: #3a2a00; }
.lv-row .c-cat, .lv-row .c-brand, .lv-row .c-size { font-size: 12.5px; color: var(--app-text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.row-star { width: 30px; height: 30px; border: 0; border-radius: 999px; background: transparent; color: var(--app-text-3); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.row-star:hover { background: var(--app-fill); color: #ff9f0a; }
.row-star.on { color: #ff9f0a; }

.pager { display: flex; justify-content: center; margin-top: 22px; }
.load-more { display: flex; justify-content: center; margin-top: 18px; }
.load-more :deep(.el-button) { height: 40px; padding: 0 22px; }

/* 批量操作条 */
.batch-bar {
  position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); z-index: 900;
  display: flex; align-items: center; gap: 6px; padding: 8px 10px 8px 16px; max-width: calc(100vw - 24px);
  background: var(--app-surface); border: 1px solid var(--app-card-border); border-radius: 999px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.2); backdrop-filter: blur(24px) saturate(1.6); -webkit-backdrop-filter: blur(24px) saturate(1.6);
  overflow-x: auto; scrollbar-width: none;
}
.batch-bar::-webkit-scrollbar { display: none; }
.bb-count { font-size: 13px; font-weight: 600; color: var(--app-text); white-space: nowrap; padding-right: 6px; }
.bb-btn {
  display: inline-flex; align-items: center; gap: 2px; height: 32px; padding: 0 12px; border: 0; border-radius: 999px;
  background: transparent; color: var(--app-text); font-size: 13px; cursor: pointer; white-space: nowrap; transition: background 0.15s, color 0.15s;
}
.bb-btn:hover { background: var(--app-fill-2); color: #0071e3; }
.bb-btn.danger { color: #ff3b30; }
.bb-btn.danger:hover { background: rgba(255, 59, 48, 0.12); color: #ff3b30; }
.bb-btn .el-icon { font-size: 12px; }
.batch-enter-active, .batch-leave-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.batch-enter-from, .batch-leave-to { opacity: 0; transform: translate(-50%, 16px); }

/* 详情弹窗 */
.detail { display: flex; gap: 22px; align-items: flex-start; }
.media-col { display: inline-flex; flex-direction: column; gap: 10px; flex: 0 0 auto; max-width: 100%; }
.player { position: relative; flex: 0 0 auto; height: min(620px, 82vh); aspect-ratio: 9 / 16; background: #000; border-radius: 18px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.player-video, .player-img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 18px; }
.muted-tip { position: absolute; left: 50%; top: 14px; transform: translateX(-50%); padding: 4px 12px; border-radius: 999px; background: rgba(0, 0, 0, 0.6); color: #fff; font-size: 12px; white-space: nowrap; pointer-events: none; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
.player-audio { width: 100%; }
.placeholder-doc { color: #ccc; }
.m-close { display: none; }

/* 上一个/下一个放在视频下方，避免遮挡画面 */
.detail-nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; }
.nav-pos { font-size: 12.5px; color: var(--app-text-3); font-variant-numeric: tabular-nums; white-space: nowrap; padding: 0 2px; }
.nav-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 38px; padding: 0 15px; border-radius: 999px;
  border: 1px solid var(--app-sep); background: var(--app-fill); color: var(--app-text);
  font-size: 13px; line-height: 1; cursor: pointer; white-space: nowrap;
  transition: background 0.18s ease, color 0.18s ease, transform 0.12s ease, opacity 0.18s ease;
}
.nav-btn.edge { padding: 0 11px; }
.nav-btn .el-icon { font-size: 16px; }
.nav-btn:hover:not(:disabled) { background: var(--app-fill-2); color: #0071e3; }
.nav-btn:active:not(:disabled) { transform: scale(0.96); }
.nav-btn:disabled { opacity: 0.35; cursor: not-allowed; }

.info { flex: 1; min-width: 250px; overflow: auto; font-size: 13px; }
.info :deep(.el-descriptions__label), .info :deep(.el-descriptions__content),
.info :deep(.el-form-item__label) { font-size: 13px; }
.meta-form { margin-top: 10px; }
.actions-wrap { display: flex; flex-direction: column; gap: 8px; margin: 12px 0; }
.actions { display: flex; gap: 10px; justify-content: center; align-items: center; flex-wrap: wrap; }
.dirty-tip { display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 12px; color: #ff9500; }
.dirty-dot { width: 6px; height: 6px; border-radius: 999px; background: #ff9500; }
.comments { margin-top: 12px; border-top: 1px solid var(--app-sep); padding-top: 10px; }
.cm-title { font-size: 14px; font-weight: 600; margin-bottom: 8px; color: var(--app-text); }
.cm-item { padding: 6px 0; border-bottom: 1px dashed var(--app-sep); }
.cm-author { font-weight: 600; font-size: 13px; color: var(--app-text); }
.cm-time {
  margin-left: 8px; padding: 1px 8px; border: 0; border-radius: 999px;
  background: rgba(0, 113, 227, 0.1); color: #0071e3; font-size: 12px; cursor: pointer; vertical-align: middle;
  font-variant-numeric: tabular-nums;
}
.cm-time:hover { background: rgba(0, 113, 227, 0.2); }
.cm-content { font-size: 13px; margin-top: 3px; color: var(--app-text); }
.cm-add { display: flex; gap: 8px; margin-top: 10px; }

/* 回收站 */
.trash-tip { font-size: 12.5px; color: var(--app-text-3); margin-bottom: 12px; line-height: 1.5; }
.trash-empty { padding: 30px 0; text-align: center; color: var(--app-text-3); font-size: 13px; }
.trash-list { display: flex; flex-direction: column; gap: 8px; }
.trash-item { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 14px; background: var(--app-fill); }
.trash-thumb { flex: 0 0 auto; width: 44px; height: 58px; border-radius: 8px; overflow: hidden; background: var(--app-fill-2); color: var(--app-text-3); display: flex; align-items: center; justify-content: center; }
.trash-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.trash-info { flex: 1; min-width: 0; }
.trash-name { font-size: 13.5px; font-weight: 500; color: var(--app-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.trash-sub { font-size: 12px; color: var(--app-text-3); margin-top: 4px; line-height: 1.45; }
.trash-sub b { color: #ff9500; font-weight: 600; }
.trash-ops { display: flex; flex-direction: column; gap: 6px; flex: 0 0 auto; }
.trash-ops .el-button { margin-left: 0; width: 84px; }
.danger-btn { color: #ff3b30; }
.danger-btn:hover { color: #ff3b30; border-color: rgba(255, 59, 48, 0.5); background: rgba(255, 59, 48, 0.08); }

/* 上传队列面板 */
.upload-panel {
  position: fixed; right: 22px; bottom: 22px; z-index: 950; width: 330px; max-width: calc(100vw - 24px);
  background: var(--app-surface); border: 1px solid var(--app-card-border); border-radius: 18px;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.22); backdrop-filter: blur(24px) saturate(1.6); -webkit-backdrop-filter: blur(24px) saturate(1.6);
  overflow: hidden;
}
.up-head { display: flex; align-items: center; justify-content: space-between; padding: 11px 14px; font-size: 13px; font-weight: 600; color: var(--app-text); border-bottom: 1px solid var(--app-sep); }
.up-close { width: 26px; height: 26px; border: 0; border-radius: 999px; background: var(--app-fill); color: var(--app-text-2); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.up-close:disabled { opacity: 0.4; cursor: not-allowed; }
.up-list { max-height: 260px; overflow-y: auto; padding: 8px 14px 12px; display: flex; flex-direction: column; gap: 10px; }
.up-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 5px; }
.up-name { font-size: 12.5px; color: var(--app-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.up-state { flex: 0 0 auto; font-size: 11.5px; color: var(--app-text-3); font-variant-numeric: tabular-nums; }
.up-state.done { color: #34c759; }
.up-state.error { color: #ff3b30; }
.up-state.skip { color: #ff9500; }
.up-err { font-size: 11.5px; color: #ff3b30; margin-top: 4px; line-height: 1.4; word-break: break-all; }

/* 拖拽上传遮罩 */
.drop-mask {
  position: fixed; inset: 0; z-index: 1600; display: flex; align-items: center; justify-content: center;
  background: var(--app-overlay); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); pointer-events: none;
}
.drop-inner {
  display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 40px 56px;
  border-radius: 26px; border: 2px dashed rgba(0, 113, 227, 0.7); background: var(--app-card); color: #0071e3;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.35);
}
.drop-title { font-size: 17px; font-weight: 600; color: var(--app-text); }
.drop-sub { font-size: 13px; color: var(--app-text-2); }
.fade-enter-active, .fade-leave-active { transition: opacity 0.18s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

@media (max-width: 1200px) { .grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
@media (max-width: 900px) { .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; } }
@media (max-width: 640px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } }

/* 手机端筛选按钮与底部筛选面板（桌面隐藏按钮） */
.m-filter-btn { display: none; }
.fc-badge {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 16px; height: 16px; padding: 0 4px; margin-left: 5px;
  border-radius: 999px; background: #0071e3; color: #fff; font-size: 11px; line-height: 1;
}
.sheet-mask {
  position: fixed; inset: 0; z-index: 2000;
  background: rgba(0, 0, 0, 0.32);
  display: flex; align-items: flex-end; justify-content: center;
}
.sheet-panel {
  width: 100%; max-width: 520px; max-height: 82dvh;
  overflow-y: auto; overscroll-behavior: contain;
  background: var(--app-card); border-radius: 22px 22px 0 0;
  padding: 8px 16px calc(16px + env(safe-area-inset-bottom));
  box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.18);
}
.sheet-grip { width: 36px; height: 5px; border-radius: 999px; background: var(--app-fill-2); margin: 2px auto 10px; }
.sheet-title { font-size: 16px; font-weight: 600; color: var(--app-text); margin-bottom: 12px; text-align: center; }
.sheet-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
.sheet-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.sheet-field.span2 { grid-column: 1 / -1; }
.sheet-field label { font-size: 12px; color: var(--app-text-3); padding-left: 4px; }
.sheet-actions { display: flex; gap: 10px; margin-top: 16px; }
.sheet-actions .el-button { flex: 1; margin-left: 0; height: 40px; }
.sheet-enter-active, .sheet-leave-active { transition: opacity 0.22s ease; }
.sheet-enter-active .sheet-panel, .sheet-leave-active .sheet-panel { transition: transform 0.24s ease; }
.sheet-enter-from, .sheet-leave-to { opacity: 0; }
.sheet-enter-from .sheet-panel, .sheet-leave-to .sheet-panel { transform: translateY(100%); }

/* 手机显示（宽度 ≤ 768px） */
@media (max-width: 768px) {
  .library { padding: 12px 12px 96px; }

  .lib-head { margin-bottom: 10px; }
  .lib-title { font-size: 19px; }
  .head-btn { padding: 6px 8px; }

  /* 筛选栏：只保留类型分段 + 搜索 + 筛选入口，其余下拉收进底部面板 */
  .filter-bar { flex-direction: column; align-items: stretch; gap: 8px; margin-bottom: 10px; }
  .filter-bar .left { display: block; width: 100%; }
  .filter-bar .left .el-select { display: none; }
  .filter-bar .left .type-group { display: flex; width: 100%; }
  .filter-bar .left .type-group :deep(.el-radio-button) { flex: 1; }
  .filter-bar .left .type-group :deep(.el-radio-button__inner) { width: 100%; padding: 7px 0; }

  .filter-bar .right { width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .filter-bar .right .w-240 { width: 100%; min-width: 0; grid-column: 1 / -1; }
  .filter-bar .right .w-240 :deep(.el-input__wrapper) { padding: 1px 8px; }
  .filter-bar .right .w-240 :deep(.el-input__inner) { font-size: 13px; }
  .filter-bar .right .m-filter-btn { display: inline-flex; margin-left: 0; }
  .filter-bar .right .act-btn { width: 100%; margin-left: 0; }
  .filter-bar .right .act-btn:last-of-type { grid-column: 1 / -1; height: 40px; }

  .chips-row { flex-wrap: nowrap; overflow-x: auto; margin: 0 -12px 10px; padding: 0 12px; scrollbar-width: none; }
  .chips-row::-webkit-scrollbar { display: none; }
  .fchip { flex: 0 0 auto; }
  .fchip-clear { flex: 0 0 auto; }

  .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .empty-box { padding: 36px 0; }
  .pager { margin-top: 16px; }

  /* 批量条在底部 Tab 栏上方 */
  .batch-bar { bottom: calc(64px + env(safe-area-inset-bottom) + 10px); padding: 6px 8px 6px 14px; gap: 2px; }
  .bb-btn { padding: 0 10px; }

  /* 详情弹窗全屏：视频在上居中放大，切换按钮在视频下方，信息与表单再往下，操作区吸底 */
  .detail { flex-direction: column; align-items: stretch; gap: 12px; }
  .media-col { width: 100%; gap: 8px; }
  .player { align-self: center; height: min(66dvh, 680px); max-width: 100%; border-radius: 16px; }
  .player-video, .player-img { border-radius: 16px; }
  .detail-nav { gap: 6px; }
  .nav-btn { flex: 1; height: 44px; padding: 0 10px; font-size: 14px; }
  .nav-btn.edge { flex: 0 0 44px; padding: 0; }
  .nav-btn .el-icon { font-size: 18px; }
  .m-close {
    display: flex; align-items: center; justify-content: center;
    position: absolute; top: 10px; right: 10px; z-index: 3;
    width: 40px; height: 40px; padding: 0; border: 0; border-radius: 999px;
    background: rgba(0, 0, 0, 0.55); color: #fff;
    backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
  }
  .m-close .el-icon { font-size: 21px; }
  .m-close:active { transform: scale(0.92); }
  .muted-tip { white-space: normal; text-align: center; max-width: calc(100% - 64px); line-height: 1.35; }
  .info { min-width: 0; width: 100%; overflow: visible; padding-bottom: 8px; }

  /* 详情操作区吸底（毛玻璃） */
  .actions-wrap {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 20;
    margin: 0; padding: 10px 14px calc(10px + env(safe-area-inset-bottom));
    background: var(--app-surface); border-top: 1px solid var(--app-sep);
    backdrop-filter: blur(22px) saturate(1.6); -webkit-backdrop-filter: blur(22px) saturate(1.6);
    flex-direction: column-reverse;
  }
  .actions { justify-content: stretch; gap: 8px; flex-wrap: nowrap; }
  .actions .el-button { margin-left: 0; }
  .actions > .el-dropdown { flex: 1; min-width: 0; }
  .actions > .el-dropdown .el-button { width: 100%; }
  .actions > .el-dropdown:first-child { flex: 1.4; }
  .actions > .el-button { flex: 0.8; padding-left: 8px; padding-right: 8px; }
  .actions > .el-dropdown:not(:first-child) { flex: 0.8; }

  .upload-panel { right: 12px; left: 12px; bottom: calc(64px + env(safe-area-inset-bottom) + 10px); width: auto; max-width: none; }
  .trash-item { flex-wrap: wrap; }
  .trash-info { flex-basis: calc(100% - 60px); }
  .trash-ops { flex-direction: row; width: 100%; justify-content: flex-end; }
}
</style>