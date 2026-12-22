"""Quick pictures while shaping: a sheet of views, sun over the camera's left shoulder."""
from garment import *
from mathutils import Vector


def show(name, at, views, size=(560, 640), lens=70, samples=8, sun=4.0, sky=0.55):
    s = bpy.context.scene
    s.view_settings.view_transform = "AgX"
    w = s.world or bpy.data.worlds.new("sky")
    s.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background") or w.node_tree.nodes.new("ShaderNodeBackground")
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.42, 0.52, 0.75, 1), sky
    light = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    light.data.energy, light.data.angle, light.data.color = sun, 0.05, (1, 0.9, 0.78)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = lens
    for o in (light, cam):
        bpy.context.collection.objects.link(o)
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y = size
    s.cycles.samples = samples
    s.render.image_settings.file_format = "PNG"
    tiles = []
    for i, v in enumerate(views):
        a = at
        if len(v) == 6:
            v, a = v[:3], v[3:]
        a = Vector((a[0], a[2], a[1]))
        off = Vector((v[0], v[2], v[1]))
        cam.location = a + off
        cam.rotation_euler = (-off).to_track_quat("-Z", "Y").to_euler()
        side = off.cross(Vector((0, 0, 1))).normalized()
        light.rotation_euler = (-(off.normalized() + side * 0.8 + Vector((0, 0, 0.9)))).to_track_quat("-Z", "Y").to_euler()
        s.render.filepath = os.path.join(CACHE, f"_{name}{i}.png")
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(s.render.filepath)
        tiles.append(pixels(img)); bpy.data.images.remove(img); os.remove(s.render.filepath)
    sheet = np.hstack(tiles)
    img = bpy.data.images.new("sheet", sheet.shape[1], sheet.shape[0])
    img.pixels.foreach_set(sheet.ravel())
    img.filepath_raw, img.file_format = os.path.join(CACHE, name + ".png"), "PNG"
    img.save()
    bpy.data.objects.remove(light); bpy.data.objects.remove(cam)
